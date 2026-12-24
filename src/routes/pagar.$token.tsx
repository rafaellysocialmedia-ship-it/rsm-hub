import { BrandTheme, useBrand } from "@/hooks/use-brand";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { CheckCircle2, Copy, CreditCard, FileCheck2, Loader2, ShieldAlert, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/billing";
import { monthName } from "@/lib/approval-message";
import { pixPayload, type PixKeyType } from "@/lib/pix";

/** Página de pagamento da mensalidade (Lote 13). Pública: o link basta. */
export const Route = createFileRoute("/pagar/$token")({
  head: () => ({
    meta: [
      { title: "Pagamento da mensalidade · RSM" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PayPage,
});

type PublicCharge = {
  client_name: string;
  responsible: string | null;
  description: string;
  service_label: string | null;
  amount: number;
  due_date: string;
  competence: string | null;
  status: "pending" | "overdue" | "paid";
  paid_date: string | null;
  reported_at: string | null;
  stage: string;
  txid: string | null;
  gateway: string;
  gateway_url: string | null;
  pix_key: string;
  pix_key_type: PixKeyType;
  merchant_name: string;
  merchant_city: string;
};

// Cores da marca da agência (Configurações › Marca), aplicadas pelo BrandTheme.
const BRAND = "var(--brand)";
const ACCENT = "var(--brand-accent)";
const dateBR = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

function PayPage() {
  const brand = useBrand();
  const { token } = Route.useParams();
  const q = useQuery({
    queryKey: ["public-charge", token],
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_charge", { _token: token });
      if (error) throw error;
      return data as unknown as PublicCharge | null;
    },
  });

  return (
    <div className="min-h-screen bg-[#f5f1f8] px-4 py-8 font-sans text-[#1f1b2d]" translate="no">
      <BrandTheme brand={brand} />
      <div className="mx-auto max-w-md">
        <p className="mb-4 text-center text-sm font-semibold tracking-wide" style={{ color: BRAND }}>
          {brand.agency_name}
        </p>
        {q.isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="size-6 animate-spin" style={{ color: ACCENT }} />
          </div>
        ) : !q.data ? (
          <Card>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <ShieldAlert className="size-8 text-[#8a83a0]" />
              <p className="font-semibold">Este link de pagamento não está disponível.</p>
              <p className="text-sm text-[#6b6480]">
                Ele pode ter sido cancelado ou substituído. Fale com a RSM pelo WhatsApp que a gente te manda o link certo.
              </p>
            </div>
          </Card>
        ) : (
          <ChargeView token={token} charge={q.data} />
        )}
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-white p-5 shadow-[0_8px_30px_rgba(66,20,93,0.08)]">{children}</div>;
}

function ChargeView({ token, charge }: { token: string; charge: PublicCharge }) {
  const brandHex = useBrand().color_base;
  const month = monthName((charge.competence ?? charge.due_date).slice(0, 7) + "-01");
  const paid = charge.status === "paid";
  const checking = !paid && charge.stage === "to_check";
  const hasPix = !!charge.pix_key;
  const payload = useMemo(
    () =>
      hasPix
        ? pixPayload({
            key: charge.pix_key,
            keyType: charge.pix_key_type,
            name: charge.merchant_name,
            city: charge.merchant_city,
            amount: Number(charge.amount),
            txid: charge.txid,
          })
        : "",
    [charge, hasPix],
  );
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!payload) return;
    void QRCode.toDataURL(payload, { margin: 1, width: 520, color: { dark: brandHex, light: "#ffffff" } }).then(setQr);
  }, [payload, brandHex]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = payload;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-[#6b6480]">{charge.client_name}</p>
        <h1 className="mt-1 text-xl font-bold" style={{ color: BRAND }}>
          Mensalidade de {month}
        </h1>
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#f5f1f8] p-4">
          <div>
            <p className="text-xs text-[#6b6480]">Valor</p>
            <p className="text-2xl font-bold tabular-nums" style={{ color: BRAND }}>
              {brl(charge.amount)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#6b6480]">Vencimento</p>
            <p className="text-2xl font-bold tabular-nums" style={{ color: BRAND }}>
              {dateBR(charge.due_date)}
            </p>
            {charge.status === "overdue" && <p className="text-xs font-semibold text-[var(--brand-accent)]">Vencida</p>}
          </div>
        </div>
      </Card>

      {paid ? (
        <Card>
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <CheckCircle2 className="size-10" style={{ color: ACCENT }} />
            <p className="text-lg font-semibold">Pagamento confirmado 💜✨</p>
            <p className="text-sm text-[#6b6480]">Recebido em {dateBR(charge.paid_date)}. Obrigada!</p>
          </div>
        </Card>
      ) : checking ? (
        <Card>
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <FileCheck2 className="size-10" style={{ color: ACCENT }} />
            <p className="text-lg font-semibold">Comprovante recebido</p>
            <p className="text-sm text-[#6b6480]">
              Enviado em {new Date(charge.reported_at ?? Date.now()).toLocaleDateString("pt-BR")}. A RSM confere e dá baixa;
              você não precisa fazer mais nada. Obrigada!
            </p>
          </div>
        </Card>
      ) : (
        charge.gateway === "asaas" ? (
          <AsaasPay token={token} />
        ) : (
        <>
          <Card>
            <h2 className="text-base font-semibold">Pague com Pix</h2>
            {hasPix ? (
              <>
                <p className="mt-1 text-sm text-[#6b6480]">
                  Abra o app do seu banco, escolha Pix › Ler QR Code, ou use o copia e cola. O valor já vem preenchido.
                </p>
                {qr && <img src={qr} alt="QR Code Pix da mensalidade" className="mx-auto mt-4 w-60 rounded-lg" />}
                <button
                  type="button"
                  onClick={copy}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white"
                  style={{ background: ACCENT }}
                >
                  {copied ? <CheckCircle2 className="size-4" /> : <Copy className="size-4" />}
                  {copied ? "Código copiado" : "Copiar Pix copia e cola"}
                </button>
                <p className="mt-3 break-all rounded-lg bg-[#f5f1f8] p-3 font-mono text-[11px] leading-snug text-[#6b6480]">
                  {payload}
                </p>
                <p className="mt-2 text-xs text-[#8a83a0]">Recebedor: {charge.merchant_name}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-[#6b6480]">
                A chave Pix ainda não foi cadastrada. Fale com a RSM pelo WhatsApp para receber os dados de pagamento.
              </p>
            )}
          </Card>
          <ReportPaid token={token} amount={Number(charge.amount)} />
        </>
        )
      )}
    </div>
  );
}

function ReportPaid({ token, amount }: { token: string; amount: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [value, setValue] = useState(amount.toFixed(2).replace(".", ","));
  const [note, setNote] = useState("");
  const send = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Anexe o comprovante (foto ou PDF).");
      if (file.size > 10 * 1024 * 1024) throw new Error("O arquivo passa de 10 MB. Envie uma foto ou PDF menor.");
      const paidValue = Number(value.replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(paidValue) || paidValue <= 0) throw new Error("Informe o valor pago.");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
      const path = `${token}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("payment-receipts").upload(path, file, { contentType: file.type || undefined });
      if (up.error) throw new Error("Não foi possível enviar o arquivo. Use foto (JPG/PNG) ou PDF de até 10 MB.");
      const { error } = await supabase.rpc("public_report_payment", {
        _token: token,
        _path: path,
        _amount: paidValue,
        _note: note.trim() || undefined,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["public-charge", token] }),
  });

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-xl border-2 bg-white py-3 text-sm font-semibold"
        style={{ borderColor: ACCENT, color: ACCENT }}
      >
        Já paguei
      </button>
    );

  return (
    <Card>
      <h2 className="text-base font-semibold">Enviar comprovante</h2>
      <p className="mt-1 text-sm text-[#6b6480]">A RSM confere o comprovante e dá baixa na mensalidade.</p>
      <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[#d9cce6] p-5 text-center text-sm">
        <Upload className="size-5" style={{ color: ACCENT }} />
        <span className="font-medium">{file ? file.name : "Toque para anexar o comprovante"}</span>
        <span className="text-xs text-[#8a83a0]">Foto ou PDF, até 10 MB · obrigatório</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <label className="mt-3 block text-sm font-medium">
        Valor pago (R$)
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#d9cce6] px-3 py-2 text-base"
        />
      </label>
      <label className="mt-3 block text-sm font-medium">
        Observação (opcional)
        <textarea
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[#d9cce6] px-3 py-2 text-sm"
        />
      </label>
      {send.error && <p className="mt-3 text-sm font-medium text-[#b42318]">{(send.error as Error).message}</p>}
      <button
        type="button"
        disabled={send.isPending || !file}
        onClick={() => send.mutate()}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-50"
        style={{ background: ACCENT }}
      >
        {send.isPending && <Loader2 className="size-4 animate-spin" />}
        Enviar comprovante
      </button>
    </Card>
  );
}

type AsaasPix = { available: boolean; image?: string | null; payload?: string | null; invoiceUrl?: string | null };

/** Cobrança pelo Asaas: Pix com valor e baixa automática, ou cartão na página segura do Asaas. */
function AsaasPay({ token }: { token: string }) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const pix = useQuery({
    queryKey: ["asaas-pix", token],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/billing/asaas/pix?token=${encodeURIComponent(token)}`);
      if (!r.ok) throw new Error("Não foi possível carregar o Pix.");
      return (await r.json()) as AsaasPix;
    },
  });
  // confere a cada 15 s se o pagamento já caiu (a baixa vem do Asaas)
  useEffect(() => {
    const t = window.setInterval(() => void qc.invalidateQueries({ queryKey: ["public-charge", token] }), 15_000);
    return () => window.clearInterval(t);
  }, [qc, token]);
  const p = pix.data;
  const copy = async () => {
    if (!p?.payload) return;
    try {
      await navigator.clipboard.writeText(p.payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* o código continua visível para copiar à mão */
    }
  };
  return (
    <>
      <Card>
        <h2 className="text-base font-semibold">Pague com Pix</h2>
        {pix.isPending ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-[#6b6480]"><Loader2 className="size-4 animate-spin" /> Gerando o Pix…</p>
        ) : p?.payload ? (
          <>
            <p className="mt-1 text-sm text-[#6b6480]">
              Abra o app do seu banco, escolha Pix › Ler QR Code, ou use o copia e cola. O valor já vem preenchido e a confirmação é automática.
            </p>
            {p.image && <img src={p.image} alt="QR Code Pix da mensalidade" className="mx-auto mt-4 w-60 rounded-lg" />}
            <button
              type="button"
              onClick={copy}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white"
              style={{ background: ACCENT }}
            >
              {copied ? <CheckCircle2 className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Código copiado" : "Copiar Pix copia e cola"}
            </button>
            <p className="mt-3 break-all rounded-lg bg-[#f5f1f8] p-3 font-mono text-[11px] leading-snug text-[#6b6480]">{p.payload}</p>
          </>
        ) : (
          <p className="mt-1 text-sm text-[#6b6480]">O Pix não carregou agora. Use o botão abaixo para pagar pela página segura.</p>
        )}
      </Card>
      {p?.invoiceUrl && (
        <Card>
          <h2 className="text-base font-semibold">Prefere cartão de crédito?</h2>
          <p className="mt-1 text-sm text-[#6b6480]">Você paga numa página segura do Asaas, nosso parceiro de pagamentos.</p>
          <a
            href={p.invoiceUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border py-3 text-sm font-semibold"
            style={{ borderColor: BRAND, color: BRAND }}
          >
            <CreditCard className="size-4" /> Pagar com cartão
          </a>
        </Card>
      )}
      <p className="text-center text-xs text-[#8a83a0]">Assim que o pagamento for confirmado, esta página mostra a confirmação.</p>
    </>
  );
}
