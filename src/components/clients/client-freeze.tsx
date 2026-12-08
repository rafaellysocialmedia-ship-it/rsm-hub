import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Handshake, Play, RotateCcw, Snowflake, XCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { LIFECYCLE_REFRESH } from "@/hooks/use-client-lifecycle";
import { useCharges, useContracts, useFinanceAccess, useFinancePlans } from "@/hooks/use-finance";
import { addDays, dateBR, daysUntil, FREEZE_REASONS, todayFortalezaISO, type ClientFreeze } from "@/lib/client-lifecycle";
import { brl } from "@/lib/billing";
import { EndContractDialog } from "@/components/clients/client-exit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function useFreezeRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const k of [...LIFECYCLE_REFRESH, "retention-exit-report", "freeze-report", "client-post-ledger", "post-ledger", "profit-report"])
      void qc.invalidateQueries({ queryKey: [k] });
  };
}

/** Quem pode congelar e resolver: administrador ou quem edita o financeiro. */
export function useCanFreeze() {
  // Lote 16: congelar/encerrar é ação crítica, só do administrador
  const f = useFinanceAccess();
  return f.isAdmin;
}

/** "Congelar cliente": motivo, data de revisão (padrão 15 dias) e entregas pausar/continuar. */
export function FreezeDialog({
  open,
  onOpenChange,
  clientId,
  clientName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  clientId: string;
  clientName: string;
}) {
  const refresh = useFreezeRefresh();
  const today = todayFortalezaISO();
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [review, setReview] = useState(addDays(today, 15));
  const [deliveries, setDeliveries] = useState<"pause" | "continue" | "">("");

  const save = useMutation({
    mutationFn: async () => {
      if (!reason) throw new Error("Escolha o motivo.");
      if (reason === "other" && !text.trim()) throw new Error("Descreva o motivo em 'Outro'.");
      if (!review || review < today) throw new Error("Escolha a data de revisão (a partir de hoje).");
      if (!deliveries) throw new Error("Escolha se as entregas pausam ou continuam.");
      const { error } = await supabase.rpc("freeze_client", {
        _client_id: clientId,
        _reason: reason,
        _reason_text: text.trim(),
        _review_date: review,
        _deliveries: deliveries,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`${clientName} congelado até a revisão de ${dateBR(review)}`);
      onOpenChange(false);
      setReason("");
      setText("");
      setDeliveries("");
      setReview(addDays(todayFortalezaISO(), 15));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Snowflake className="h-4 w-4 text-sky-600" aria-hidden /> Congelar cliente
          </DialogTitle>
          <DialogDescription>
            Enquanto {clientName} estiver congelado, não saem cobranças novas nem lembretes, e as cobranças abertas ficam
            "Em negociação". O portal continua aberto para o cliente.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Motivo</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger aria-label="Motivo">
                <SelectValue placeholder="Escolha o motivo" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(FREEZE_REASONS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="frz-text">{reason === "other" ? "Qual o motivo?" : "Detalhes (opcional)"}</Label>
            <Textarea id="frz-text" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="frz-review">Data de revisão</Label>
            <Input id="frz-review" type="date" min={today} value={review} onChange={(e) => setReview(e.target.value)} />
            <span className="text-xs text-muted-foreground">Padrão: 15 dias. Nesse dia aparece "Decidir sobre {clientName}" no Início.</span>
          </div>
          <div className="grid gap-1.5">
            <Label>Entregas</Label>
            <RadioGroup value={deliveries} onValueChange={(v) => setDeliveries(v as "pause" | "continue")} className="grid gap-2">
              <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", deliveries === "pause" && "border-primary bg-primary/5")}>
                <RadioGroupItem value="pause" className="mt-0.5" />
                <span>
                  <span className="font-medium">Pausar</span>
                  <span className="block text-xs text-muted-foreground">
                    Posts futuros saem do calendário ativo (sem apagar) e o mês não conta no saldo do plano.
                  </span>
                </span>
              </label>
              <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", deliveries === "continue" && "border-primary bg-primary/5")}>
                <RadioGroupItem value="continue" className="mt-0.5" />
                <span>
                  <span className="font-medium">Continuar</span>
                  <span className="block text-xs text-muted-foreground">
                    Tudo segue normal; as horas lançadas ficam marcadas como "em negociação" no lucro por cliente.
                  </span>
                </span>
              </label>
            </RadioGroup>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()} className="gap-1.5">
            <Snowflake className="h-4 w-4" aria-hidden /> Congelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Decisão sobre um cliente congelado: Reativar, Renegociar, Encerrar ou Adiar a revisão. */
export function FreezeDecision({
  freeze,
  clientName,
  size = "sm",
  showPostpone = true,
}: {
  freeze: ClientFreeze;
  clientName: string;
  size?: "sm" | "default";
  showPostpone?: boolean;
}) {
  const refresh = useFreezeRefresh();
  const [dialog, setDialog] = useState<null | "reactivate" | "renegotiate" | "close" | "postpone">(null);
  const reactivate = useMutation({
    mutationFn: async (note: string) => {
      const { error } = await supabase.rpc("reactivate_frozen_client", { _freeze_id: freeze.id, _note: note });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`${clientName} voltou a Ativo`);
      setDialog(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const closeFreeze = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("close_frozen_client", { _freeze_id: freeze.id, _note: "" });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`${clientName} está em saída. Siga o checklist de saída na ficha.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [note, setNote] = useState("");

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size={size} className="gap-1.5" onClick={() => setDialog("reactivate")}>
          <Play className="h-3.5 w-3.5" aria-hidden /> Reativar
        </Button>
        <Button size={size} variant="outline" className="gap-1.5" onClick={() => setDialog("renegotiate")}>
          <Handshake className="h-3.5 w-3.5" aria-hidden /> Renegociar
        </Button>
        <Button size={size} variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setDialog("close")}>
          <XCircle className="h-3.5 w-3.5" aria-hidden /> Encerrar
        </Button>
        {showPostpone && (
          <Button size={size} variant="ghost" className="gap-1.5" onClick={() => setDialog("postpone")}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Adiar revisão
          </Button>
        )}
      </div>

      <Dialog open={dialog === "reactivate"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reativar {clientName}?</DialogTitle>
            <DialogDescription>
              Volta a Ativo: as cobranças "Em negociação" voltam ao status normal, os posts pausados voltam ao calendário e a
              cobrança automática recomeça.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="react-note">Observação (opcional)</Label>
            <Textarea id="react-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Voltar
            </Button>
            <Button disabled={reactivate.isPending} onClick={() => reactivate.mutate(note)}>
              Reativar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RenegotiateFreezeDialog
        open={dialog === "renegotiate"}
        onOpenChange={(o) => setDialog(o ? "renegotiate" : null)}
        freeze={freeze}
        clientName={clientName}
      />
      <PostponeDialog open={dialog === "postpone"} onOpenChange={(o) => setDialog(o ? "postpone" : null)} freeze={freeze} />
      <EndContractDialog
        open={dialog === "close"}
        onOpenChange={(o) => setDialog(o ? "close" : null)}
        clientId={freeze.client_id}
        clientName={clientName}
        beforeSave={() => closeFreeze.mutateAsync()}
      />
    </>
  );
}

function PostponeDialog({ open, onOpenChange, freeze }: { open: boolean; onOpenChange: (o: boolean) => void; freeze: ClientFreeze }) {
  const refresh = useFreezeRefresh();
  const today = todayFortalezaISO();
  const [date, setDate] = useState(addDays(today, 7));
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("postpone_freeze_review", { _freeze_id: freeze.id, _new_date: date, _reason: reason.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`Revisão adiada para ${dateBR(date)}`);
      onOpenChange(false);
      setReason("");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adiar a revisão</DialogTitle>
          <DialogDescription>Revisão atual: {dateBR(freeze.review_date)}. O motivo fica na linha do tempo da negociação.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="pp-date">Nova data</Label>
            <Input id="pp-date" type="date" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pp-reason">Motivo</Label>
            <Textarea id="pp-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: cliente pediu até o dia 20 para responder" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button disabled={save.isPending || reason.trim().length < 3} onClick={() => save.mutate()} className="gap-1.5">
            <RotateCcw className="h-4 w-4" aria-hidden /> Adiar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const AGREEMENTS: Record<string, string> = {
  installments: "Parcelamento",
  discount: "Desconto",
  new_value: "Novo valor",
  new_plan: "Novo plano",
};

/** Renegociar: registra o acordo, cancela as cobranças antigas ("renegociada") e gera as do acordo. */
function RenegotiateFreezeDialog({
  open,
  onOpenChange,
  freeze,
  clientName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  freeze: ClientFreeze;
  clientName: string;
}) {
  const refresh = useFreezeRefresh();
  const charges = useCharges(freeze.client_id);
  const contracts = useContracts(freeze.client_id);
  const plans = useFinancePlans();
  const today = todayFortalezaISO();
  const negotiating = (charges.data ?? []).filter((c) => c.status === "negotiation");
  const owed = negotiating.reduce((s, c) => s + Number(c.amount), 0);
  const contract = (contracts.data ?? []).find((c) => c.status === "active");
  const [kind, setKind] = useState("installments");
  const [total, setTotal] = useState("");
  const [parts, setParts] = useState("2");
  const [first, setFirst] = useState(addDays(today, 7));
  const [newMonthly, setNewMonthly] = useState("");
  const [planKey, setPlanKey] = useState("none");
  const [note, setNote] = useState("");

  const totalNum = Number((total || String(owed)).replace(",", "."));
  const n = Math.max(1, Math.min(24, Number(parts) || 1));
  const installments = (() => {
    if (!Number.isFinite(totalNum) || totalNum <= 0) return [] as { amount: number; due_date: string }[];
    const cents = Math.round(totalNum * 100);
    const base = Math.floor(cents / n);
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(first + "T12:00:00");
      d.setMonth(d.getMonth() + i);
      return { amount: (i === n - 1 ? cents - base * (n - 1) : base) / 100, due_date: d.toLocaleDateString("en-CA") };
    });
  })();

  const save = useMutation({
    mutationFn: async () => {
      if (!installments.length) throw new Error("Informe o valor do acordo.");
      if (first < today) throw new Error("O primeiro vencimento precisa ser a partir de hoje.");
      const monthly = newMonthly ? Number(newMonthly.replace(",", ".")) : null;
      if (monthly != null && (!Number.isFinite(monthly) || monthly <= 0)) throw new Error("Nova mensalidade inválida.");
      const { error } = await supabase.rpc("renegotiate_frozen_client", {
        _freeze_id: freeze.id,
        _kind: kind,
        _note: note.trim(),
        _installments: installments,
        _contract_amount: monthly,
        _plan_key: planKey === "none" ? null : planKey,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`Acordo registrado: ${installments.length} cobrança(s) nova(s). ${clientName} voltou a Ativo.`);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Renegociar com {clientName}</DialogTitle>
          <DialogDescription>
            {negotiating.length
              ? `${negotiating.length} cobrança(s) em negociação somam ${brl(owed)}. Elas serão canceladas como "renegociada" e trocadas pelas cobranças do acordo.`
              : "Não há cobranças em negociação. As cobranças do acordo serão criadas normalmente."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Tipo de acordo</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger aria-label="Tipo de acordo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(AGREEMENTS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="rn-total">Valor do acordo (R$)</Label>
              <Input id="rn-total" inputMode="decimal" placeholder={owed ? String(owed) : "0"} value={total} onChange={(e) => setTotal(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rn-parts">Parcelas</Label>
              <Input id="rn-parts" inputMode="numeric" value={parts} onChange={(e) => setParts(e.target.value.replace(/\D/g, "").slice(0, 2))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rn-first">1º vencimento</Label>
              <Input id="rn-first" type="date" min={today} value={first} onChange={(e) => setFirst(e.target.value)} />
            </div>
          </div>
          {installments.length > 0 && (
            <ul className="rounded-lg border bg-muted/30 p-2 text-xs">
              {installments.map((it, i) => (
                <li key={i} className="flex justify-between py-0.5">
                  <span>
                    Parcela {i + 1}/{installments.length} · vence {dateBR(it.due_date)}
                  </span>
                  <span className="font-medium tabular-nums">{brl(it.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="rn-monthly">Nova mensalidade (opcional)</Label>
              <Input
                id="rn-monthly"
                inputMode="decimal"
                placeholder={contract ? String(contract.amount) : "sem contrato"}
                disabled={!contract}
                value={newMonthly}
                onChange={(e) => setNewMonthly(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Novo plano (opcional)</Label>
              <Select value={planKey} onValueChange={setPlanKey} disabled={!contract}>
                <SelectTrigger aria-label="Novo plano">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Manter</SelectItem>
                  {(plans.data ?? []).map((p) => (
                    <SelectItem key={p.key} value={p.key}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rn-note">Detalhes do acordo</Label>
            <Textarea id="rn-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: 10% de desconto à vista no Pix" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button disabled={save.isPending || !installments.length} onClick={() => save.mutate()} className="gap-1.5">
            <Handshake className="h-4 w-4" aria-hidden /> Registrar acordo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Card "Congelado" na ficha: motivo, revisão e as decisões. */
export function FreezeCard({ freeze, clientName, canManage }: { freeze: ClientFreeze; clientName: string; canManage: boolean }) {
  const d = daysUntil(freeze.review_date);
  return (
    <div className="rounded-xl border border-sky-500/40 bg-sky-500/[0.04] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            <Snowflake className="h-4 w-4 text-sky-600" aria-hidden />
            Congelado desde {dateBR(freeze.started_on)} ·{" "}
            {d > 0 ? `revisão em ${d} dia${d === 1 ? "" : "s"} (${dateBR(freeze.review_date)})` : d === 0 ? "revisão hoje" : `revisão atrasada (${dateBR(freeze.review_date)})`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {FREEZE_REASONS[freeze.reason]}
            {freeze.reason_text ? ` · ${freeze.reason_text}` : ""} · entregas {freeze.deliveries === "pause" ? "pausadas" : "continuando"}. Sem
            cobranças novas nem lembretes; relatório mensal automático pausado; portal continua aberto.
          </p>
        </div>
        {canManage && <FreezeDecision freeze={freeze} clientName={clientName} />}
      </div>
    </div>
  );
}

/** Início: "Decidir sobre <cliente>" na data de revisão. */
export function FreezeReviewBanner() {
  const canManage = useCanFreeze();
  const today = todayFortalezaISO();
  const q = useQuery({
    queryKey: ["client-freezes", "due", today],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_freezes")
        .select("*, clients(name, trade_name)")
        .eq("status", "open")
        .lte("review_date", today)
        .order("review_date");
      if (error) throw error;
      return (data ?? []) as unknown as (ClientFreeze & { clients: { name: string; trade_name: string | null } | null })[];
    },
  });
  if (!canManage || !q.data?.length) return null;
  return (
    <section aria-label="Clientes congelados para decidir" className="space-y-2">
      {q.data.map((f) => {
        const name = f.clients?.trade_name || f.clients?.name || "Cliente";
        return (
          <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/[0.05] p-4">
            <div>
              <p className="flex items-center gap-2 font-semibold">
                <Snowflake className="h-4 w-4 text-sky-600" aria-hidden /> Decidir sobre {name}
              </p>
              <p className="text-sm text-muted-foreground">
                Congelado desde {dateBR(f.started_on)} · {FREEZE_REASONS[f.reason]} · revisão {f.review_date < today ? "atrasada, era " : "hoje, "}
                {dateBR(f.review_date)}
              </p>
            </div>
            <FreezeDecision freeze={f} clientName={name} />
          </div>
        );
      })}
    </section>
  );
}
