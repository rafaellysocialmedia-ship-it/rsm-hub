import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, FileSearch, History, Link2, Loader2, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useBillingSettings, usePaymentMethods } from "@/hooks/use-finance";
import { whatsappUrl } from "@/lib/approval-message";
import {
  brl,
  fillBillingMessage,
  payUrl,
  REMINDER_CHANNEL_LABEL,
  REMINDER_LABEL,
  reminderKindFor,
  type ReminderKind,
} from "@/lib/billing";
import { dateBR, todayISO, type FinanceCharge } from "@/lib/finance-core";
import { todayLocalISO } from "@/lib/finance-alerts";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type BillingClient = { id: string; name: string; phone?: string | null; responsible?: string | null };
export type ChargeReminder = {
  id: string;
  charge_id: string;
  kind: string;
  channel: string;
  recipient: string | null;
  sent_at: string;
};

const invalidate = (qc: ReturnType<typeof useQueryClient>) => {
  void qc.invalidateQueries({ queryKey: ["finance-charges"] });
  void qc.invalidateQueries({ queryKey: ["finance-history"] });
  void qc.invalidateQueries({ queryKey: ["finance-charge-reminders"] });
};

/** Selo extra da etapa: "Aguardando revisão" ou "Conferir". */
export function StageBadge({ charge }: { charge: Pick<FinanceCharge, "billing_stage" | "status" | "reported_amount" | "amount"> }) {
  if (charge.status === "paid" || charge.status === "cancelled" || charge.status === "negotiation") return null;
  if (charge.billing_stage === "review")
    return (
      <span className="inline-flex items-center rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
        Aguardando revisão
      </span>
    );
  if (charge.billing_stage === "to_check")
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2 py-0.5 text-[11px] font-medium text-fuchsia-700 dark:text-fuchsia-300">
          <FileSearch className="size-3" aria-hidden /> Conferir
        </span>
        {charge.reported_amount != null && Number(charge.reported_amount) !== Number(charge.amount) && (
          <span className="pl-1 text-[11px] text-fuchsia-700 dark:text-fuchsia-300">
            Informou {brl(charge.reported_amount)}
          </span>
        )}
      </span>
    );
  return null;
}

/** Mensagem do lembrete certo para hoje (antes, no dia ou depois do vencimento). */
export function useReminderText() {
  const { data: settings } = useBillingSettings();
  return (charge: FinanceCharge, client?: BillingClient | null) => {
    const kind: ReminderKind = reminderKindFor(charge.due_date, todayLocalISO());
    const template =
      kind === "before" ? settings?.reminder_before : kind === "due" ? settings?.reminder_due : settings?.reminder_after;
    return {
      kind,
      text: fillBillingMessage(template, kind, {
        nome: client?.responsible || client?.name,
        competence: charge.competence,
        dueDate: charge.due_date,
        amount: Number(charge.amount),
        link: payUrl(charge.pay_token),
      }),
    };
  };
}

/** Copiar link de pagamento e cobrar pelo WhatsApp (registra no histórico). */
export function ChargeLinkActions({ charge, client }: { charge: FinanceCharge; client?: BillingClient | null }) {
  const qc = useQueryClient();
  const reminderText = useReminderText();
  const released = charge.billing_stage !== "review";
  const log = useMutation({
    mutationFn: async (kind: ReminderKind) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("finance_charge_reminders").insert({
        charge_id: charge.id,
        kind,
        channel: "whatsapp",
        recipient: client?.phone ?? null,
        sent_by: auth.user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["finance-charge-reminders"] }),
  });
  if (!released || charge.status === "paid" || charge.status === "cancelled" || charge.status === "negotiation") return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        title="Copiar link de pagamento"
        aria-label={`Copiar link de pagamento de ${client?.name ?? "cliente"}`}
        onClick={async () => {
          await navigator.clipboard.writeText(payUrl(charge.pay_token)).catch(() => undefined);
          toast.success("Link de pagamento copiado");
        }}
      >
        <Link2 className="h-4 w-4" />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        title="Cobrar pelo WhatsApp"
        aria-label={`Cobrar ${client?.name ?? "cliente"} pelo WhatsApp`}
        onClick={() => {
          const { kind, text } = reminderText(charge, client);
          window.open(whatsappUrl(client?.phone, text), "_blank", "noopener");
          log.mutate(kind);
        }}
      >
        <MessageCircle className="h-4 w-4 text-emerald-600" />
      </Button>
    </>
  );
}

/** Lembretes já enviados desta cobrança. */
export function ReminderHistory({ reminders }: { reminders: ChargeReminder[] }) {
  if (!reminders.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="mt-0.5 inline-flex items-center gap-1 pl-1 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
        >
          <History className="size-3" aria-hidden />
          {reminders.length} lembrete{reminders.length === 1 ? "" : "s"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" align="start">
        <p className="mb-2 text-xs font-semibold">Lembretes enviados</p>
        <ul className="space-y-1.5">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 text-xs">
              <span>
                <span className="font-medium">{REMINDER_LABEL[r.kind] ?? r.kind}</span>
                <span className="block text-muted-foreground">{REMINDER_CHANNEL_LABEL[r.channel] ?? r.channel}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {new Date(r.sent_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Primeira cobrança do cliente: revisar e liberar (aí ela passa a ter link e lembretes). */
export function ReleaseChargeButton({ charge }: { charge: FinanceCharge }) {
  const qc = useQueryClient();
  const release = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("finance_charges").update({ billing_stage: "released" }).eq("id", charge.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate(qc);
      toast.success("Cobrança liberada: link e lembretes ativos");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (charge.billing_stage !== "review" || charge.status === "paid" || charge.status === "cancelled") return null;
  return (
    <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={release.isPending} onClick={() => release.mutate()}>
      <Send className="h-3.5 w-3.5" /> Liberar
    </Button>
  );
}

/** Conferir o comprovante enviado pelo cliente e dar baixa. */
export function ReviewPaymentDialog({ charge, onClose }: { charge: FinanceCharge | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: methods = [] } = usePaymentMethods(true);
  const [amount, setAmount] = useState("");
  const [paidDate, setPaidDate] = useState(todayISO());
  const [methodId, setMethodId] = useState("none");
  const [accept, setAccept] = useState(false);

  useEffect(() => {
    if (!charge) return;
    setAmount(String(charge.reported_amount ?? charge.amount).replace(".", ","));
    setPaidDate(new Date(charge.reported_at ?? Date.now()).toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" }));
    setMethodId(
      charge.payment_method_id ?? methods.find((m) => m.key === "pix")?.id ?? methods.find((m) => m.is_default)?.id ?? "none",
    );
    setAccept(false);
  }, [charge, methods]);

  const receipt = useQuery({
    queryKey: ["receipt-url", charge?.receipt_path],
    enabled: !!charge?.receipt_path,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("payment-receipts").createSignedUrl(charge!.receipt_path!, 600);
      if (error) throw error;
      return data.signedUrl;
    },
  });

  const value = Number(amount.replace(/\./g, "").replace(",", "."));
  const different = charge != null && Number.isFinite(value) && Math.round(value * 100) !== Math.round(Number(charge.amount) * 100);
  const isPdf = /\.pdf$/i.test(charge?.receipt_path ?? "");

  const confirm = useMutation({
    mutationFn: async () => {
      if (!charge) return "";
      const { data, error } = await supabase.rpc("confirm_charge_payment", {
        _charge_id: charge.id,
        _amount: value,
        _paid_date: paidDate,
        _payment_method_id: methodId === "none" ? undefined : methodId,
        _accept_difference: accept,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (result) => {
      invalidate(qc);
      if (result === "different_amount") {
        toast.warning("Valor diferente da mensalidade: a cobrança continua em Conferir.");
        return;
      }
      toast.success(result === "already_paid" ? "Esta cobrança já estava paga" : "Pagamento confirmado");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!charge} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Conferir pagamento</DialogTitle>
          <DialogDescription>
            {charge ? `${charge.description} · valor ${brl(charge.amount)} · venc. ${dateBR(charge.due_date)}` : ""}
          </DialogDescription>
        </DialogHeader>
        {charge && (
          <div className="grid gap-4">
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              {charge.reported_at ? (
                <p>
                  Cliente informou <strong>{brl(charge.reported_amount)}</strong> em{" "}
                  {new Date(charge.reported_at).toLocaleString("pt-BR")}.
                  {charge.report_note && <span className="mt-1 block text-muted-foreground">“{charge.report_note}”</span>}
                </p>
              ) : (
                <p className="text-muted-foreground">Sem comprovante enviado pelo cliente.</p>
              )}
              {charge.receipt_path &&
                (receipt.data ? (
                  isPdf ? (
                    <Button asChild size="sm" variant="outline" className="mt-2 gap-1.5">
                      <a href={receipt.data} target="_blank" rel="noopener noreferrer">
                        Abrir comprovante (PDF) <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  ) : (
                    <a href={receipt.data} target="_blank" rel="noopener noreferrer" className="mt-2 block">
                      <img src={receipt.data} alt="Comprovante enviado pelo cliente" className="max-h-72 w-full rounded-md border object-contain" />
                    </a>
                  )
                ) : (
                  <Loader2 className="mt-2 h-4 w-4 animate-spin text-muted-foreground" />
                ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Valor recebido (R$)</Label>
                <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Data do pagamento</Label>
                <Input type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Forma de pagamento</Label>
                <Select value={methodId} onValueChange={setMethodId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não definida</SelectItem>
                    {methods.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {different && (
              <label className="flex items-start gap-2 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-3 text-sm">
                <Checkbox checked={accept} onCheckedChange={(v) => setAccept(!!v)} className="mt-0.5" />
                <span>
                  O valor é diferente de {brl(charge.amount)}. Marque só se combinou esse valor com o cliente; sem marcar, a
                  cobrança continua em Conferir.
                </span>
              </label>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button
            onClick={() => confirm.mutate()}
            disabled={confirm.isPending || !Number.isFinite(value) || value <= 0}
            className="gap-1.5"
          >
            <CheckCircle2 className="h-4 w-4" /> {confirm.isPending ? "Confirmando..." : "Confirmar pagamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
