/**
 * Integração com o Asaas (cobranças Pix e cartão, baixa automática por webhook).
 * Segredos no Cloudflare: ASAAS_API_KEY, ASAAS_ENV ("sandbox" ou "production"), ASAAS_WEBHOOK_TOKEN.
 */
export type AsaasEnv = "sandbox" | "production";

export function asaasEnv(): AsaasEnv {
  return process.env.ASAAS_ENV === "production" ? "production" : "sandbox";
}
export function asaasConfigured() {
  return !!process.env.ASAAS_API_KEY;
}
const baseUrl = () => (asaasEnv() === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3");

export class AsaasError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new AsaasError("A chave do Asaas não está configurada no servidor.", 500, "not_configured");
  const res = await fetch(`${baseUrl()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      access_token: key,
      "User-Agent": "RSM Hub",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data as { errors?: { code?: string; description?: string }[] } | null)?.errors?.[0];
    const msg =
      res.status === 401
        ? "A chave do Asaas é inválida ou é de outro ambiente (sandbox x produção)."
        : err?.description || `O Asaas respondeu com erro ${res.status}.`;
    throw new AsaasError(msg, res.status, err?.code);
  }
  return data as T;
}

const onlyDigits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function validDocument(doc: string | null | undefined) {
  const d = onlyDigits(doc);
  return d.length === 11 || d.length === 14;
}

/** Cria o cliente no Asaas com os avisos do Asaas desligados (quem avisa o cliente é o app). */
export async function createCustomer(c: { name: string; cnpj: string | null; email: string | null; phone: string | null; clientId: string }) {
  if (!validDocument(c.cnpj)) throw new AsaasError("Cadastre o CPF ou CNPJ do cliente para gerar a cobrança no Asaas.", 400, "no_document");
  const phone = onlyDigits(c.phone);
  const r = await call<{ id: string }>("/customers", {
    method: "POST",
    body: {
      name: c.name,
      cpfCnpj: onlyDigits(c.cnpj),
      email: c.email || undefined,
      mobilePhone: phone.length >= 10 ? phone.slice(-11) : undefined,
      externalReference: c.clientId,
      notificationDisabled: true,
    },
  });
  return r.id;
}

export type AsaasPayment = { id: string; invoiceUrl?: string; status?: string; value?: number; dueDate?: string };

/** Multa e juros de toda cobrança nova (25/12/2026): 2% de multa e 1% de juros ao mês após o vencimento. */
export const LATE_FINE_PERCENT = 2;
export const LATE_INTEREST_PERCENT_MONTH = 1;

/** Cobrança com o cliente escolhendo a forma (Pix ou cartão) na página do app / do Asaas. */
export function createPayment(p: { customer: string; value: number; dueDate: string; description: string; chargeId: string }) {
  return call<AsaasPayment>("/payments", {
    method: "POST",
    body: {
      customer: p.customer,
      billingType: "UNDEFINED",
      value: Number(p.value.toFixed(2)),
      dueDate: p.dueDate,
      description: p.description.slice(0, 500),
      externalReference: p.chargeId,
      fine: { value: LATE_FINE_PERCENT, type: "PERCENTAGE" },
      interest: { value: LATE_INTEREST_PERCENT_MONTH },
    },
  });
}

export function updatePayment(id: string, p: { value: number; dueDate: string; description: string }) {
  return call<AsaasPayment>(`/payments/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: { value: Number(p.value.toFixed(2)), dueDate: p.dueDate, description: p.description.slice(0, 500) },
  });
}

export function deletePayment(id: string) {
  return call<{ deleted?: boolean }>(`/payments/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function pixQrCode(id: string) {
  const r = await call<{ encodedImage?: string; payload?: string; expirationDate?: string }>(
    `/payments/${encodeURIComponent(id)}/pixQrCode`,
  );
  return { image: r.encodedImage ? `data:image/png;base64,${r.encodedImage}` : null, payload: r.payload ?? null, expiresAt: r.expirationDate ?? null };
}

/** Teste de conexão (lista 1 cliente). */
export async function ping() {
  await call<unknown>("/customers?limit=1");
  return true;
}

export type PixFeeRule = {
  fixed: number | null;
  percentage: number | null;
  min: number | null;
  max: number | null;
  freePerMonth: number;
  usedThisMonth: number;
  promoUntil: string | null;
};

/** Taxa do Pix da conta (GET /myAccount/fees/), já com a taxa promocional quando estiver valendo. */
export async function pixFeeRule(): Promise<PixFeeRule> {
  const r = await call<{ payment?: { pix?: Record<string, unknown> } }>("/myAccount/fees/");
  const p = (r.payment?.pix ?? {}) as Record<string, number | string | null | undefined>;
  const num = (v: unknown) => (typeof v === "number" ? v : v == null || v === "" ? null : Number(v));
  const promoUntil = typeof p.discountExpiration === "string" ? p.discountExpiration : null;
  const promoOn = !!promoUntil && new Date(promoUntil).getTime() > Date.now();
  const fixedPromo = num(p.fixedFeeValueWithDiscount);
  return {
    fixed: promoOn && fixedPromo != null ? fixedPromo : num(p.fixedFeeValue),
    percentage: num(p.percentageFee),
    min: num(p.minimumFeeValue),
    max: num(p.maximumFeeValue),
    freePerMonth: num(p.monthlyCreditsWithoutFee) ?? 0,
    usedThisMonth: num(p.creditsReceivedOfCurrentMonth) ?? 0,
    promoUntil: promoOn ? promoUntil : null,
  };
}
