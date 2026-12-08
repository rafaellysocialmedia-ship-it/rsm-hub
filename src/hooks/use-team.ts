import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export type TeamMember = {
  user_id: string;
  name: string;
  email: string;
  is_admin: boolean;
  roles: string[];
  active: boolean;
  see_all_clients: boolean;
  last_sign_in_at: string | null;
  invited_at: string | null;
  client_ids: string[];
  overrides: Record<string, number>;
};

export type RoleRow = { key: string; label: string; description: string | null; sort_order: number };

export function useTeamOverview(enabled = true) {
  return useQuery({
    queryKey: ["team-overview"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("team_overview" as never);
      if (error) throw error;
      return (data ?? []) as unknown as TeamMember[];
    },
  });
}

export function useAppRoles(enabled = true) {
  return useQuery({
    queryKey: ["app-roles"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("app_roles").select("key,label,description,sort_order").order("sort_order");
      if (error) throw error;
      // "client" e "team" são chaves antigas de acesso, não papéis da equipe
      return ((data ?? []) as RoleRow[]).filter((r) => !["administrator", "client", "team"].includes(r.key));
    },
  });
}

