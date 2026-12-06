import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DoorOpen, Hourglass, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { LIFECYCLE_REFRESH, useLifecycleSettings } from "@/hooks/use-client-lifecycle";
import {
  addDays,
  dateBR,
  daysUntil,
  DEFAULT_FAREWELL,
  EXIT_CHECKLIST,
  EXIT_REASONS,
  fillLifecycleMessage,
  todayFortalezaISO,
  type ClientExit,
} from "@/lib/client-lifecycle";
import { LifecycleMessageDialog } from "@/components/clients/lifecycle-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const k of LIFECYCLE_REFRESH) void qc.invalidateQueries({ queryKey: [k] });
  };
}

/** "Encerrar contrato": registra o pedido de saída; o cliente fica "Em saída" até a data final. */
export function EndContractDialog({
  open,
  onOpenChange,
  clientId,
  clientName,
  beforeSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  clientId: string;
  clientName: string;
  /** Lote 15c: encerrar um congelado fecha o congelamento antes de registrar a saída. */
  beforeSave?: () => Promise<unknown>;
}) {
  const { user } = useAuth();
  const settings = useLifecycleSettings();
  const refresh = useRefresh();
  const today = todayFortalezaISO();
  const [requested, setRequested] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [tryRevert, setTryRevert] = useState(false);
  const notice = settings.data?.notice_days ?? 30;
  const end = endDate || addDays(requested || today, notice);

  const save = useMutation({
    mutationFn: async () => {
      if (!requested) throw new Error("Informe a data do pedido.");
      if (!reason) throw new Error("Escolha o motivo.");
      if (reason === "other" && !text.trim()) throw new Error("Descreva o motivo em 'Outro'.");
      if (end < requested) throw new Error("A data final não pode ser antes do pedido.");
      if (beforeSave) await beforeSave();
      const { error } = await supabase.from("client_exits").insert({
        client_id: clientId,
        requested_on: requested,
        end_date: end,
        reason,
        reason_text: text.trim(),
        try_revert: tryRevert,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success(`${clientName} está em saída até ${dateBR(end)}`);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Encerrar contrato</DialogTitle>
          <DialogDescription>
            {clientName} fica <b>Em saída</b> até a data final. Nada muda no portal nem nas cobranças até lá.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="exit-req">Data do pedido</Label>
              <Input id="exit-req" type="date" value={requested} onChange={(e) => setRequested(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="exit-end">Data final</Label>
              <Input id="exit-end" type="date" value={end} onChange={(e) => setEndDate(e.target.value)} />
              <span className="text-xs text-muted-foreground">Padrão: {notice} dias após o pedido.</span>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Motivo</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger aria-label="Motivo">
                <SelectValue placeholder="Escolha o motivo" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(EXIT_REASONS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="exit-text">{reason === "other" ? "Qual o motivo?" : "Detalhes (opcional)"}</Label>
            <Textarea id="exit-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={tryRevert} onCheckedChange={(v) => setTryRevert(!!v)} />
            Vamos tentar reverter?
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Registrar saída
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Card "Em saída": contagem regressiva, checklist de saída, despedida, reverter ou encerrar já. */
export function ExitCard({
  exit,
  client,
}: {
  exit: ClientExit;
  client: { id: string; name: string; responsible: string | null; email: string | null; whatsapp: string | null; phone: string | null };
}) {
  const settings = useLifecycleSettings();
  const refresh = useRefresh();
  const [farewellOpen, setFarewellOpen] = useState(false);
  const [confirm, setConfirm] = useState<"revert" | "close" | null>(null);
  const d = daysUntil(exit.end_date);
  const items: Record<string, boolean> = { ...(exit.checklist ?? {}), farewell: !!exit.checklist?.farewell || !!exit.farewell_sent_at };
  const done = EXIT_CHECKLIST.filter((i) => items[i.key]).length;

  const patch = useMutation({
    mutationFn: async (p: { checklist?: Record<string, boolean>; farewell_sent_at?: string; status?: string }) => {
      const { error } = await supabase.from("client_exits").update(p).eq("id", exit.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const closeNow = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("close_client_exit_now", { _exit_id: exit.id });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success("Contrato encerrado. O histórico continua na ficha.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="border-amber-500/40">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Hourglass className="h-4 w-4 text-amber-600" />
            Em saída · {d > 0 ? `faltam ${d} dia${d === 1 ? "" : "s"}` : d === 0 ? "termina hoje" : "data final passou"}
          </CardTitle>
          <CardDescription>
            Pedido em {dateBR(exit.requested_on)} · data final {dateBR(exit.end_date)} · motivo:{" "}
            {EXIT_REASONS[exit.reason]}
            {exit.reason_text ? ` (${exit.reason_text})` : ""}
            {exit.try_revert ? " · tentando reverter" : ""}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setFarewellOpen(true)}>
            <Send className="h-3.5 w-3.5" /> Despedida
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setConfirm("revert")}>
            <RotateCcw className="h-3.5 w-3.5" /> Cliente revertido
          </Button>
          <Button size="sm" variant="destructive" className="gap-1.5" onClick={() => setConfirm("close")}>
            <DoorOpen className="h-3.5 w-3.5" /> Encerrar agora
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <p className="mb-2 text-xs text-muted-foreground">
          Checklist de saída · {done} de {EXIT_CHECKLIST.length}. Na data final o cliente vira <b>Encerrado</b> sozinho: sai
          da cobrança, do portal, da lista padrão e do relatório mensal, e o histórico fica guardado.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {EXIT_CHECKLIST.map((i) => (
            <li key={i.key} className="flex items-start gap-2 rounded-lg border p-2.5 text-sm">
              <Checkbox
                className="mt-0.5"
                checked={!!items[i.key]}
                aria-label={i.label}
                onCheckedChange={(v) => patch.mutate({ checklist: { ...(exit.checklist ?? {}), [i.key]: !!v } })}
              />
              <span className={items[i.key] ? "text-muted-foreground line-through" : ""}>{i.label}</span>
            </li>
          ))}
        </ul>
      </CardContent>
      <LifecycleMessageDialog
        open={farewellOpen}
        onOpenChange={setFarewellOpen}
        kind="farewell"
        clientId={client.id}
        email={client.email}
        phone={client.whatsapp || client.phone}
        initialText={fillLifecycleMessage(settings.data?.farewell_message ?? DEFAULT_FAREWELL, {
          nome: client.responsible || client.name,
          dataFinal: exit.end_date,
        })}
        onSent={() =>
          patch.mutate({
            farewell_sent_at: new Date().toISOString(),
            checklist: { ...(exit.checklist ?? {}), farewell: true },
          })
        }
      />
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "revert" ? "Cliente revertido?" : "Encerrar agora?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "revert"
                ? `${client.name} volta a ficar ativo e a saída entra no relatório de Retenção como revertida.`
                : `${client.name} vira Encerrado hoje: sai da cobrança, do portal e da lista padrão. O histórico fica guardado.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => (confirm === "revert" ? patch.mutate({ status: "reverted" }) : closeNow.mutate())}
            >
              {confirm === "revert" ? "Sim, revertido" : "Encerrar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
