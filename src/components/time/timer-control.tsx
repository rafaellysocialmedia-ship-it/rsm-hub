import { useEffect, useState } from "react";
import { Pause, Play, Timer } from "lucide-react";

import { useRunningTimer, useStartTimer, useStopTimer } from "@/hooks/use-time";
import { ACTIVITIES, fmtElapsed, type Activity } from "@/lib/time-tracking";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Segundos desde um instante, atualizando a cada segundo. */
export function useElapsed(startedAt: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? (now - new Date(startedAt).getTime()) / 1000 : 0;
}

/**
 * Timer "Iniciar/Pausar" da tarefa ou do post. Ao pausar, as horas são lançadas
 * no cliente, com a atividade escolhida (já vem sugerida) e ligadas à tarefa/post.
 */
export function TimerControl({
  clientId,
  taskId,
  postId,
  label,
  suggested,
  className,
}: {
  clientId: string | null;
  taskId?: string | null;
  postId?: string | null;
  label: string;
  suggested: Activity;
  className?: string;
}) {
  const running = useRunningTimer();
  const start = useStartTimer();
  const stop = useStopTimer();
  const [activity, setActivity] = useState<Activity>(clientId ? suggested : "internal");
  useEffect(() => setActivity(clientId ? suggested : "internal"), [suggested, clientId]);

  const t = running.data;
  const mine = !!t && ((taskId && t.task_id === taskId) || (postId && t.post_id === postId));
  const elapsed = useElapsed(mine ? t?.started_at : null);
  const busy = start.isPending || stop.isPending;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-lg border p-2",
        mine ? "border-brand-accent/40 bg-brand-accent/5" : "border-border bg-muted/30",
        className,
      )}
    >
      <Timer className={cn("h-4 w-4 shrink-0", mine ? "text-brand-accent" : "text-muted-foreground")} aria-hidden />
      <Select value={activity} onValueChange={(v) => setActivity(v as Activity)} disabled={!!mine}>
        <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Atividade">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ACTIVITIES.filter((a) => (clientId ? true : a.value === "internal")).map((a) => (
            <SelectItem key={a.value} value={a.value}>
              {a.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {mine ? (
        <>
          <span className="font-mono text-sm tabular-nums text-brand-accent" aria-live="polite">
            {fmtElapsed(elapsed)}
          </span>
          <Button type="button" size="sm" variant="outline" className="ml-auto h-8 gap-1.5" disabled={busy} onClick={() => stop.mutate()}>
            <Pause className="h-3.5 w-3.5" /> Pausar
          </Button>
        </>
      ) : (
        <Button
          type="button"
          size="sm"
          className="ml-auto h-8 gap-1.5"
          disabled={busy}
          onClick={() => start.mutate({ clientId, activity, taskId, postId, label })}
        >
          <Play className="h-3.5 w-3.5" /> Iniciar
        </Button>
      )}
      {!clientId && <p className="w-full text-[11px] text-muted-foreground">Sem cliente: as horas entram como Interno.</p>}
    </div>
  );
}
