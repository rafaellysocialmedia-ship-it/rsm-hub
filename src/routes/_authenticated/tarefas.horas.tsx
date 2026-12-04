import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing, ChevronLeft, ChevronRight, Pencil, Plus, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDeleteEntry, useTimeClients, useTimeEntries, type TimeEntry } from "@/hooks/use-time";
import { activityLabel, addDaysISO, fmtMinutes, todayFortaleza, weekStart } from "@/lib/time-tracking";
import { TimeEntryDialog } from "@/components/time/quick-log";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/tarefas/horas")({
  head: () => ({ meta: [{ title: "Minhas horas · RSM" }] }),
  component: HoursPage,
});

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function HoursPage() {
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole("administrator");
  const [week, setWeek] = useState(() => weekStart(todayFortaleza()));
  const [person, setPerson] = useState<string | null>(null);
  const [editing, setEditing] = useState<TimeEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const uid = person ?? user?.id ?? null;
  const end = addDaysISO(week, 6);
  const entries = useTimeEntries(week, end, uid);
  const { data: clients = [] } = useTimeClients();
  const del = useDeleteEntry();
  const clientName = (id: string | null) => (id ? (clients.find((c) => c.id === id)?.name ?? "Cliente") : "Interno");

  const staff = useQuery({
    queryKey: ["time-staff"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id, role").in("role", ["administrator", "team"]);
      const ids = [...new Set((roles ?? []).map((r) => r.user_id))];
      const { data: profiles } = await supabase.from("profiles").select("id, name, email").in("id", ids);
      return (profiles ?? []).map((p) => ({ id: p.id, name: p.name || p.email || "Sem nome" })).sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysISO(week, i)), [week]);
  const list = entries.data ?? [];
  const total = list.reduce((s, e) => s + e.minutes, 0);
  const internal = list.filter((e) => !e.client_id || clients.find((c) => c.id === e.client_id)?.is_internal).reduce((s, e) => s + e.minutes, 0);
  const today = todayFortaleza();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{person && person !== user?.id ? "Horas da equipe" : "Minhas horas"}</h1>
          <p className="text-sm text-muted-foreground">Confira a semana e corrija o que precisar. Use o timer na tarefa ou no post, ou "Lançar horas" no topo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Select value={uid ?? ""} onValueChange={(v) => setPerson(v === user?.id ? null : v)}>
              <SelectTrigger className="w-[200px]" aria-label="Pessoa">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(staff.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.id === user?.id ? `${p.name} (eu)` : p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Lançar horas
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="outline" aria-label="Semana anterior" onClick={() => setWeek(addDaysISO(week, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[190px] text-center text-sm font-medium">
            {week.slice(8)}/{week.slice(5, 7)} a {end.slice(8)}/{end.slice(5, 7)}/{end.slice(0, 4)}
          </span>
          <Button size="icon" variant="outline" aria-label="Próxima semana" onClick={() => setWeek(addDaysISO(week, 7))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          {week !== weekStart(today) && (
            <Button size="sm" variant="ghost" onClick={() => setWeek(weekStart(today))}>
              Esta semana
            </Button>
          )}
        </div>
        <div className="flex gap-4 text-sm">
          <span>
            Total <strong className="tabular-nums">{fmtMinutes(total)}</strong>
          </span>
          <span className="text-muted-foreground">
            Clientes {fmtMinutes(total - internal)} · Interno {fmtMinutes(internal)}
          </span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-7">
        {days.map((d, i) => {
          const items = list.filter((e) => e.entry_date === d);
          const sum = items.reduce((s, e) => s + e.minutes, 0);
          return (
            <Card key={d} className={d === today ? "border-brand-accent/50" : ""}>
              <CardContent className="space-y-2 p-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold">
                    {WEEKDAYS[i]} {d.slice(8)}/{d.slice(5, 7)}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">{sum ? fmtMinutes(sum) : "—"}</span>
                </div>
                {items.map((e) => (
                  <div key={e.id} className="group rounded-md border bg-muted/30 p-2 text-xs">
                    <p className="font-medium">{clientName(e.client_id)}</p>
                    <p className="text-muted-foreground">
                      {activityLabel(e.activity)} · {fmtMinutes(e.minutes)}
                      {e.source === "timer" && <Timer className="ml-1 inline h-3 w-3" aria-label="pelo timer" />}
                    </p>
                    {e.note && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{e.note}</p>}
                    <div className="mt-1 flex gap-1">
                      <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => setEditing(e)}>
                        <Pencil className="mr-1 h-3 w-3" /> Corrigir
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-1.5 text-[11px] text-destructive"
                        aria-label="Apagar lançamento"
                        onClick={() => window.confirm("Apagar este lançamento?") && del.mutate(e.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {(!person || person === user?.id) && <ReminderToggle />}

      <TimeEntryDialog open={adding} onOpenChange={setAdding} userId={person && person !== user?.id ? person : null} />
      <TimeEntryDialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} entry={editing} />
    </div>
  );
}

function ReminderToggle() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const pref = useQuery({
    queryKey: ["time-prefs", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase.from("time_prefs").select("reminder_enabled").maybeSingle();
      return data?.reminder_enabled ?? true;
    },
  });
  const save = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.from("time_prefs").upsert({ user_id: user!.id, reminder_enabled: v, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: (_, v) => {
      void qc.invalidateQueries({ queryKey: ["time-prefs"] });
      toast.success(v ? "Lembrete das 18h ligado" : "Lembrete das 18h desligado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const on = pref.data ?? true;
  return (
    <label className="flex items-center gap-3 self-start rounded-lg border p-3 text-sm">
      {on ? <BellRing className="h-4 w-4 text-muted-foreground" /> : <BellOff className="h-4 w-4 text-muted-foreground" />}
      Lembrete às 18h quando eu não lançar nada no dia (segunda a sexta)
      <Switch checked={on} onCheckedChange={(v) => save.mutate(v)} />
    </label>
  );
}
