import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Clock, Pause, Plus } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { useRunningTimer, useSaveEntry, useStopTimer, useTimeClients, type TimeEntry } from "@/hooks/use-time";
import { ACTIVITIES, DURATION_SHORTCUTS, activityLabel, fmtElapsed, fmtMinutes, todayFortaleza, type Activity } from "@/lib/time-tracking";
import { useElapsed } from "@/components/time/timer-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { cn } from "@/lib/utils";

/** Lançar (ou corrigir) horas: cliente, atividade, duração com atalhos e data. */
export function TimeEntryDialog({
  open,
  onOpenChange,
  entry,
  userId,
  defaultClientId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entry?: TimeEntry | null;
  /** Administrador lançando para outra pessoa. */
  userId?: string | null;
  /** Cliente já escolhido (ex.: aberto na ficha do cliente). */
  defaultClientId?: string | null;
}) {
  const { data: clients = [] } = useTimeClients();
  const save = useSaveEntry();
  const [clientId, setClientId] = useState("");
  const [activity, setActivity] = useState<Activity>("design");
  const [minutes, setMinutes] = useState(30);
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(todayFortaleza());
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setClientId(entry?.client_id ?? defaultClientId ?? "");
    setActivity((entry?.activity as Activity) ?? "design");
    setMinutes(entry?.minutes ?? 30);
    setCustom(entry && !DURATION_SHORTCUTS.some((d) => d.minutes === entry.minutes) ? String(entry.minutes) : "");
    setDate(entry?.entry_date ?? todayFortaleza());
    setNote(entry?.note ?? "");
  }, [open, entry, defaultClientId]);

  const internal = activity === "internal";
  const total = custom ? Number(custom) : minutes;
  const valid = Number.isFinite(total) && total >= 1 && total <= 960 && (internal || !!clientId);

  const submit = () =>
    save.mutate(
      { id: entry?.id, user_id: entry ? undefined : (userId ?? undefined), client_id: internal ? null : clientId, activity, entry_date: date, minutes: Math.round(total), note },
      {
        onSuccess: () => {
          toast.success(entry ? "Lançamento corrigido" : `${fmtMinutes(total)} lançados`);
          onOpenChange(false);
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{entry ? "Corrigir horas" : "Lançar horas"}</DialogTitle>
          <DialogDescription>Leva poucos segundos. As horas ficam ligadas ao cliente e à atividade.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Atividade</Label>
            <Select value={activity} onValueChange={(v) => setActivity(v as Activity)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIVITIES.map((a) => (
                  <SelectItem key={a.value} value={a.value}>
                    {a.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!internal && (
            <div className="space-y-1.5">
              <Label>Cliente</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.is_internal ? " (interno)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Duração</Label>
            <div className="flex flex-wrap gap-2">
              {DURATION_SHORTCUTS.map((d) => (
                <Button
                  key={d.minutes}
                  type="button"
                  size="sm"
                  variant={!custom && minutes === d.minutes ? "default" : "outline"}
                  onClick={() => {
                    setMinutes(d.minutes);
                    setCustom("");
                  }}
                >
                  {d.label}
                </Button>
              ))}
              <Input
                className="h-9 w-28"
                inputMode="numeric"
                placeholder="outro (min)"
                aria-label="Outra duração em minutos"
                value={custom}
                onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 3))}
              />
            </div>
            {custom && valid && <p className="text-xs text-muted-foreground">= {fmtMinutes(total)}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Data</Label>
            <Input type="date" value={date} max={todayFortaleza()} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Observação (opcional)</Label>
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!valid || save.isPending} onClick={submit}>
            {save.isPending ? "Salvando..." : entry ? "Salvar correção" : "Lançar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** No topo: timer em andamento (com Pausar) e o botão "Lançar horas". Só para a equipe. */
export function TopbarTimeActions() {
  const { hasRole } = useAuth();
  const staff = hasRole("administrator") || hasRole("team");
  const running = useRunningTimer();
  const stop = useStopTimer();
  const { data: clients = [] } = useTimeClients();
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const routeClient = /^\/clientes\/([0-9a-f-]{36})/.exec(path)?.[1] ?? null;
  const t = running.data;
  const elapsed = useElapsed(t?.started_at);
  if (!staff) return null;
  const client = t?.client_id ? clients.find((c) => c.id === t.client_id)?.name : null;
  return (
    <>
      {t && (
        <div className="hidden items-center gap-1.5 rounded-full border border-brand-accent/40 bg-brand-accent/10 py-0.5 pl-3 pr-1 text-xs sm:flex">
          <span className="max-w-[220px] truncate" title={t.label}>
            {activityLabel(t.activity)}
            {client ? ` · ${client}` : ""}
          </span>
          <span className="font-mono tabular-nums text-brand-accent">{fmtElapsed(elapsed)}</span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 rounded-full p-0"
            aria-label="Pausar timer"
            disabled={stop.isPending}
            onClick={() => stop.mutate()}
          >
            <Pause className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
      <Button size="sm" variant="outline" className={cn("h-8 gap-1.5")} onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> Lançar horas
      </Button>
      <Button asChild size="sm" variant="ghost" className="hidden h-8 gap-1.5 md:inline-flex">
        <Link to="/tarefas/horas">
          <Clock className="h-3.5 w-3.5" /> Minhas horas
        </Link>
      </Button>
      <TimeEntryDialog open={open} onOpenChange={setOpen} defaultClientId={routeClient} />
    </>
  );
}
