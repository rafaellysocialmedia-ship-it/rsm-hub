import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { moduleArea, type AccessArea, type AccessLevel, type MyAccess } from "@/lib/access";

export type PermissionAction = "view" | "create" | "edit" | "delete";

export type PermissionRow = { module_key: string; action: string };

export type ModuleRow = {
  key: string;
  label: string;
  parent_key: string | null;
  sector_key: string | null;
  route: string | null;
  sort_order: number;
  is_active: boolean;
};

/**
 * Dynamic module permissions for the current user.
 *
 * Lote 16: cada módulo pertence a uma área (lib/access.ts); o nível da
 * pessoa na área vem do banco (my_access), que aplica as mesmas regras nas
 * políticas. Portal do cliente segue como antes.
 */
export function usePermissions() {
  const { user, hasRole, loading: authLoading } = useAuth();
  const isAdmin = hasRole("administrator");
  const isStaff = isAdmin || hasRole("team");

  const {
    data: modules,
    isLoading: loadingModules,
    error: modulesError,
  } = useQuery({
    queryKey: ["app-modules"],
    enabled: !!user?.id,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_modules")
        .select("key,label,parent_key,sector_key,route,sort_order,is_active")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ModuleRow[];
    },
  });

  const {
    data: access,
    isLoading: loadingPerms,
    error: permsError,
  } = useQuery({
    queryKey: ["my-access", user?.id],
    enabled: !!user?.id,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_access" as never);
      if (error) throw error;
      return data as unknown as MyAccess;
    },
  });

  /**
   * Visibility overrides configured by the administrator
   * ("Gerenciar Visualizações"). RLS only returns the rows that apply to the
   * current user (own role, own user id, own client).
   */
  const {
    data: visibility,
    isLoading: loadingVisibility,
    error: visibilityError,
  } = useQuery({
    queryKey: ["module-visibility-mine", user?.id],
    enabled: !!user?.id,
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("module_visibility").select("module_key,visible");
      if (error) throw error;
      return (data ?? []) as { module_key: string; visible: boolean }[];
    },
  });

  const hidden = useMemo(() => {
    const s = new Set<string>();
    (visibility ?? []).forEach((v) => {
      if (!v.visible) s.add(v.module_key);
    });
    return s;
  }, [visibility]);

  const loading = authLoading || loadingModules || loadingPerms || loadingVisibility;

  const parentOf = useMemo(() => {
    const m = new Map<string, string | null>();
    (modules ?? []).forEach((x) => m.set(x.key, x.parent_key));
    return m;
  }, [modules]);

  /** true when the admin turned this module (or its parent) off for the user */
  const isHidden = (moduleKey: string) => {
    if (hidden.size === 0) return false;
    let key: string | null | undefined = moduleKey;
    let guard = 0;
    while (key && guard++ < 5) {
      if (hidden.has(key)) return true;
      key = parentOf.get(key) ?? null;
    }
    return false;
  };

  /** Nível do usuário numa área (0 nenhum, 1 ver, 2 editar). */
  const level = (area: AccessArea): AccessLevel => {
    if (isAdmin) return 2;
    if (!access || !access.active) return 0;
    return (access.areas?.[area] ?? 0) as AccessLevel;
  };

  const can = (moduleKey: string, action: PermissionAction = "view") => {
    if (isAdmin) return true;
    // visibility rules apply to everyone except the administrator
    if (isHidden(moduleKey)) return false;
    if (loading || modulesError || permsError || visibilityError) return false;
    // portal do cliente: segue como antes
    if (!isStaff) return action === "view";
    return level(moduleArea(moduleKey)) >= (action === "view" ? 1 : 2);
  };

  // Cliente novo ainda não tem equipe atribuída: o banco só deixa ver (e
  // portanto usar) o cliente recém-criado por quem é admin ou vê todos.
  const canCreateClient =
    isAdmin || (level("clientes") >= 2 && !!access?.see_all_clients);

  return {
    can,
    canCreateClient,
    modules: modules ?? [],
    access: access ?? null,
    level,
    active: isAdmin || !isStaff || (access?.active ?? true),
    isAdmin,
    isStaff,
    loading,
    error: modulesError || permsError || visibilityError,
  };
}
