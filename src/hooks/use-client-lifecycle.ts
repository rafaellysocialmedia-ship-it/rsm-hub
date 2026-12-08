import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import type { ClientExit, ClientFreeze } from "@/lib/client-lifecycle";

/** Saídas de clientes (todas; a ficha e a lista usam a aberta de cada cliente). */
export function useClientExits(enabled = true) {
  return useQuery({
    queryKey: ["client-exits"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_exits_safe" as never).select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ClientExit[];
    },
  });
}

export function openExitOf(exits: ClientExit[] | undefined, clientId: string) {
  return (exits ?? []).find((e) => e.client_id === clientId && e.status === "in_progress") ?? null;
}

export type ClientContact = {
  id: string;
  client_id: string;
  role: "decision" | "approver" | "finance" | "other";
  name: string;
  whatsapp: string | null;
  email: string | null;
  notes: string;
};

export const CONTACT_ROLES: Record<ClientContact["role"], string> = {
  decision: "Decisor",
  approver: "Aprovador",
  finance: "Financeiro",
  other: "Outro",
};

export function useClientContacts(clientId: string) {
  return useQuery({
    queryKey: ["client-contacts", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_contacts")
        .select("*")
        .eq("client_id", clientId)
        .order("role")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as ClientContact[];
    },
  });
}

export function useLifecycleSettings() {
  return useQuery({
    queryKey: ["client-lifecycle-settings"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_lifecycle_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export type OnboardingState = {
  manual: Record<string, boolean>;
  welcomeSentAt: string | null;
  completedAt: string | null;
  auto: Record<string, boolean>;
};

/** Checklist de onboarding: o que já dá para conferir sozinho + as marcações manuais. */
export function useOnboardingState(clientId: string, enabled = true) {
  return useQuery({
    queryKey: ["client-onboarding-checklist", clientId],
    enabled,
    queryFn: async (): Promise<OnboardingState> => {
      const [row, charges, strategy, client, accounts, ig, contacts, approvers] = await Promise.all([
        supabase.from("client_onboarding_checklist").select("*").eq("client_id", clientId).maybeSingle(),
        supabase.from("finance_charges").select("id", { count: "exact", head: true }).eq("client_id", clientId),
        supabase.from("client_strategies").select("fields").eq("client_id", clientId).maybeSingle(),
        supabase.from("clients").select("logo_url").eq("id", clientId).maybeSingle(),
        supabase.from("client_accounts").select("id", { count: "exact", head: true }).eq("client_id", clientId),
        supabase.from("instagram_connections").select("client_id", { count: "exact", head: true }).eq("client_id", clientId),
        supabase.from("client_contacts").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("role", "approver"),
        supabase.from("client_approvers").select("id", { count: "exact", head: true }).eq("client_id", clientId),
      ]);
      const f = (strategy.data?.fields ?? {}) as Record<string, string>;
      const filled = (k: string) => !!String(f[k] ?? "").trim();
      return {
        manual: ((row.data?.items ?? {}) as Record<string, boolean>) || {},
        welcomeSentAt: row.data?.welcome_sent_at ?? null,
        completedAt: row.data?.completed_at ?? null,
        auto: {
          first_charge: (charges.count ?? 0) > 0,
          briefing: filled("objective") && filled("audience"),
          identity: !!client.data?.logo_url && filled("identity_colors"),
          access: (accounts.count ?? 0) > 0,
          instagram: (ig.count ?? 0) > 0,
          approver_registered: (contacts.count ?? 0) + (approvers.count ?? 0) > 0,
          welcome: !!row.data?.welcome_sent_at,
        },
      };
    },
  });
}

/** Item concluído = marcado à mão ou conferido sozinho (aprovador pede os dois). */
export function onboardingDone(state: OnboardingState | undefined, key: string) {
  if (!state) return false;
  if (key === "approver") return state.auto.approver_registered && !!state.manual.approver;
  return !!state.manual[key] || !!state.auto[key];
}

export function useSaveOnboarding(clientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: { items?: Record<string, boolean>; welcome_sent_at?: string; completed_at?: string | null }) => {
      const { error } = await supabase
        .from("client_onboarding_checklist")
        .upsert({ client_id: clientId, ...patch, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["client-onboarding-checklist", clientId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export const LIFECYCLE_REFRESH = [
  "client-exits",
  "client-freezes",
  "client-freeze-events",
  "finance-charges",
  "finance-transactions",
  "posts",
  "client-month-facts",
  "clients",
  "management-clients",
  "client-onboarding-checklist",
  "client-contacts",
  "retention",
  "header-facts",
];


export type ClientNextStep = { client_id: string; next_step: string; updated_at: string };

/** Próximo passo de cada cliente (tabela só da equipe; o cliente não lê). */
export function useNextSteps(enabled = true) {
  return useQuery({
    queryKey: ["client-next-steps"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_next_steps").select("client_id,next_step,updated_at");
      if (error) throw error;
      return new Map((data ?? []).map((r) => [r.client_id, r as ClientNextStep]));
    },
  });
}

/** Lote 15c: congelamentos (abertos e o histórico). */
export function useClientFreezes(enabled = true) {
  return useQuery({
    queryKey: ["client-freezes"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_freezes_safe" as never).select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ClientFreeze[];
    },
  });
}

export function openFreezeOf(freezes: ClientFreeze[] | undefined, clientId: string) {
  return (freezes ?? []).find((f) => f.client_id === clientId && f.status === "open") ?? null;
}
