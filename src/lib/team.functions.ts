import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(supabase: {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
}, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "administrator" });
  if (error) throw new Error("Falha ao verificar permissão");
  if (!data) throw new Error("Apenas administradores");
}

type InviteInput = {
  email: string;
  /** "administrator" ou a chave de um papel (social_media, designer…) */
  roleKey: string;
  clientIds?: string[];
  seeAllClients?: boolean;
};

/** Convite por e-mail já com papel e clientes atribuídos (Lote 16). */
export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: InviteInput) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const email = data.email.trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("Email inválido");
    if (!data.roleKey) throw new Error("Escolha o papel");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.roleKey !== "administrator") {
      const { data: role } = await supabaseAdmin.from("app_roles").select("key").eq("key", data.roleKey).maybeSingle();
      if (!role) throw new Error("Papel inválido");
    }

    const { data: invited, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email);
    if (error || !invited?.user) throw new Error(error?.message ?? "Falha ao convidar");
    const uid = invited.user.id;

    const isAdmin = data.roleKey === "administrator";
    // o cadastro automático cria todo login novo como "cliente"; quem é da equipe não pode ficar com esse papel
    const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
      { user_id: uid, role: isAdmin ? "administrator" : "team" },
      { onConflict: "user_id,role" },
    );
    if (roleError) throw new Error(roleError.message);
    await supabaseAdmin.from("user_roles").delete().eq("user_id", uid).eq("role", "client");
    await supabaseAdmin.from("user_app_roles").delete().eq("user_id", uid).in("role_key", ["client", "team"]);
    if (!isAdmin) {
      await supabaseAdmin.from("user_app_roles").delete().eq("user_id", uid);
      const { error: appRoleError } = await supabaseAdmin
        .from("user_app_roles")
        .insert({ user_id: uid, role_key: data.roleKey, assigned_by: context.userId });
      if (appRoleError) throw new Error(appRoleError.message);
      await supabaseAdmin.from("member_access" as never).upsert(
        { user_id: uid, see_all_clients: !!data.seeAllClients, active: true, updated_by: context.userId } as never,
        { onConflict: "user_id" },
      );
      const ids = Array.from(new Set(data.clientIds ?? []));
      if (ids.length) {
        await supabaseAdmin.from("client_team_members").insert(
          ids.map((client_id) => ({ client_id, user_id: uid, role_label: "Equipe", created_by: context.userId })),
        );
      }
    }
    return { ok: true, userId: uid };
  });

/**
 * Desativar (em vez de excluir): perde o acesso na hora. As regras do banco
 * deixam de liberar qualquer dado e o login fica bloqueado; o histórico fica.
 */
export const setMemberActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { userId: string; active: boolean }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    if (data.userId === context.userId) throw new Error("Você não pode desativar a própria conta");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: targetIsAdmin } = await supabaseAdmin.rpc("has_role", { _user_id: data.userId, _role: "administrator" });
    if (targetIsAdmin) throw new Error("Não é possível desativar um administrador");

    const { error } = await supabaseAdmin.from("member_access" as never).upsert(
      {
        user_id: data.userId,
        active: data.active,
        deactivated_at: data.active ? null : new Date().toISOString(),
        deactivated_by: data.active ? null : context.userId,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);

    // bloqueia o login e a renovação da sessão
    const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: data.active ? "none" : "876000h",
    } as never);
    if (banError) throw new Error(banError.message);
    return { ok: true };
  });
