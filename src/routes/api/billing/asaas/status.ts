import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { asaasConfigured, asaasEnv, ping } from "@/lib/asaas.server";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

/** Situação da integração para Configurações (só administrador). Nunca devolve a chave. */
export const Route = createFileRoute("/api/billing/asaas/status")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return new Response("Unauthorized", { status: 401 });
        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser(token);
        if (!u.user) return new Response("Unauthorized", { status: 401 });
        const { data: admin } = await sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" });
        if (!admin) return new Response("Forbidden", { status: 403 });
        const base = {
          configured: asaasConfigured(),
          env: asaasEnv(),
          webhookConfigured: !!process.env.ASAAS_WEBHOOK_TOKEN,
          webhookUrl: `${new URL(request.url).origin.replace("portal.", "app.")}/api/billing/asaas/webhook`,
        };
        if (!base.configured) return json({ ...base, ok: false });
        try {
          await ping();
          return json({ ...base, ok: true });
        } catch (e) {
          return json({ ...base, ok: false, error: (e as Error).message });
        }
      },
    },
  },
});
