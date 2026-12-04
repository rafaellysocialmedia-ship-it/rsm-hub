import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { fmtMinutes, type Activity } from "@/lib/time-tracking";

export type RunningTimer = {
  user_id: string;
  started_at: string;
  client_id: string | null;
  activity: string;
  task_id: string | null;
  post_id: string | null;
  label: string;
};

/** Timer em andamento da pessoa logada (ou null). */
export function useRunningTimer() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["time-timer", user?.id],
    enabled: !!user?.id,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("time_timers").select("*").maybeSingle();
      if (error) throw error;
      return (data as RunningTimer | null) ?? null;
    },
  });
}

function useInvalidateTime() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["time-timer"] });
    void qc.invalidateQueries({ queryKey: ["time-entries"] });
    void qc.invalidateQueries({ queryKey: ["client-hours"] });
    void qc.invalidateQueries({ queryKey: ["profit-report"] });
  };
}

export function useStartTimer() {
  const done = useInvalidateTime();
  return useMutation({
    mutationFn: async (v: { clientId: string | null; activity: Activity; taskId?: string | null; postId?: string | null; label?: string }) => {
      const { data, error } = await supabase.rpc("start_time_timer", {
        _client_id: v.clientId as string,
        _activity: v.activity,
        _task_id: v.taskId ?? undefined,
        _post_id: v.postId ?? undefined,
        _label: v.label ?? "",
      });
      if (error) throw error;
      return data as { stopped: { minutes: number } | null };
    },
    onSuccess: (r) => {
      done();
      if (r?.stopped?.minutes) toast.info(`O timer anterior foi pausado e lançou ${fmtMinutes(r.stopped.minutes)}.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useStopTimer() {
  const done = useInvalidateTime();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("stop_time_timer");
      if (error) throw error;
      return data as { minutes: number } | null;
    },
    onSuccess: (r) => {
      done();
      if (r?.minutes) toast.success(`${fmtMinutes(r.minutes)} lançados`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export type TimeEntry = {
  id: string;
  user_id: string;
  client_id: string | null;
  activity: string;
  entry_date: string;
  minutes: number;
  task_id: string | null;
  post_id: string | null;
  source: string;
  note: string;
};

/** Lançamentos entre duas datas (inclusive). Sem userId: os da pessoa logada. */
export function useTimeEntries(from: string, to: string, userId?: string | null) {
  const { user } = useAuth();
  const uid = userId ?? user?.id;
  return useQuery({
    queryKey: ["time-entries", uid, from, to],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("time_entries")
        .select("*")
        .eq("user_id", uid!)
        .gte("entry_date", from)
        .lte("entry_date", to)
        .order("entry_date")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as TimeEntry[];
    },
  });
}

export function useSaveEntry() {
  const done = useInvalidateTime();
  return useMutation({
    mutationFn: async (v: Partial<TimeEntry> & { id?: string }) => {
      const payload = {
        client_id: v.activity === "internal" ? null : (v.client_id ?? null),
        activity: v.activity!,
        entry_date: v.entry_date!,
        minutes: v.minutes!,
        note: v.note ?? "",
      };
      const q = v.id
        ? supabase.from("time_entries").update(payload).eq("id", v.id)
        : supabase.from("time_entries").insert({ ...payload, source: "manual", ...(v.user_id ? { user_id: v.user_id } : {}) });
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => done(),
    onError: (e: Error) => toast.error(/check/i.test(e.message) ? "Escolha o cliente (ou a atividade Interno)." : e.message),
  });
}

export function useDeleteEntry() {
  const done = useInvalidateTime();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("time_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      done();
      toast.success("Lançamento apagado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Clientes ativos para escolher no lançamento (inclui o cliente interno). */
export function useTimeClients() {
  return useQuery({
    queryKey: ["time-clients"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, name, is_internal")
        .eq("status", "active")
        .eq("churned", false)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type ClientHours = { month: string; used_hours: number; planned_hours: number | null; by_activity: Record<string, number> };

export function useClientHours(clientId: string | null | undefined, month?: string) {
  return useQuery({
    queryKey: ["client-hours", clientId, month ?? "now"],
    enabled: !!clientId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("client_hours_summary", { _client_id: clientId!, _month: month });
      if (error) throw error;
      return data as unknown as ClientHours;
    },
  });
}
