/**
 * WhatsApp oficial da Meta (Cloud API). Só no servidor.
 * Segredos no Cloudflare: WHATSAPP_TOKEN (token permanente de usuário do sistema).
 * Variáveis: WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_WABA_ID (identificações, não são segredo).
 */
import { WA_LANGUAGE, WA_TEMPLATES, type WaTemplateName } from "@/lib/whatsapp-templates";

const GRAPH = "https://graph.facebook.com/v23.0";

export function waEnv() {
  return {
    token: process.env.WHATSAPP_TOKEN ?? "",
    phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    wabaId: process.env.WHATSAPP_WABA_ID ?? "",
  };
}
export const waConfigured = () => {
  const e = waEnv();
  return !!(e.token && e.phoneId);
};

export class WaError extends Error {
  constructor(message: string, public code?: number, public subcode?: number) {
    super(message);
  }
}

async function wa<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${GRAPH}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${waEnv().token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await r.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_subcode?: number; error_data?: { details?: string } } };
  if (!r.ok || body.error) {
    const e = body.error ?? {};
    throw new WaError(e.error_data?.details || e.message || `WhatsApp respondeu ${r.status}`, e.code, e.error_subcode);
  }
  return body as T;
}

/** Envia um modelo aprovado. params na ordem dos {{n}} do texto. */
export async function sendTemplate(to: string, name: WaTemplateName, params: string[]) {
  const expected = WA_TEMPLATES[name].params.length;
  if (params.length !== expected) throw new WaError(`O modelo ${name} precisa de ${expected} valores.`);
  const r = await wa<{ messages?: { id: string }[] }>(`${waEnv().phoneId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name,
        language: { code: WA_LANGUAGE },
        components: [
          // WhatsApp recusa valores vazios ou com quebra de linha
          { type: "body", parameters: params.map((p) => ({ type: "text", text: (p || "-").replace(/\s*\n\s*/g, " ").slice(0, 900) })) },
        ],
      },
    }),
  });
  return r.messages?.[0]?.id ?? null;
}

export async function waStatus() {
  const { phoneId, wabaId } = waEnv();
  const phone = await wa<{ display_phone_number?: string; verified_name?: string; quality_rating?: string; name_status?: string }>(
    `${phoneId}?fields=display_phone_number,verified_name,quality_rating,name_status`,
  );
  let templates: { name: string; status: string; category: string }[] = [];
  if (wabaId) {
    const t = await wa<{ data: { name: string; status: string; category: string }[] }>(
      `${wabaId}/message_templates?fields=name,status,category&limit=100`,
    );
    templates = t.data ?? [];
  }
  return { phone, templates };
}

export function friendlyWaError(e: unknown): string {
  if (!(e instanceof WaError)) return (e as Error)?.message || "Erro desconhecido no WhatsApp.";
  if (e.code === 190) return "O token do WhatsApp expirou ou foi trocado. Gere um novo e atualize no Cloudflare.";
  if (e.code === 131026) return "Esse número não tem WhatsApp ou não pode receber mensagens.";
  if (e.code === 132001) return "O modelo de mensagem ainda não foi aprovado pela Meta (ou o nome está diferente).";
  if (e.code === 131047) return "Fora da janela de 24h: só modelos aprovados podem ser enviados.";
  if (e.code === 131042) return "Problema no pagamento da conta do WhatsApp. Confira a forma de pagamento no Gerenciador do WhatsApp.";
  if (e.code === 133010) return "O número do RSM ainda não foi registrado na Meta.";
  return `O WhatsApp recusou: ${e.message}`;
}
