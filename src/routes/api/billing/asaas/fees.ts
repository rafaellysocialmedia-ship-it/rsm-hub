import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { asaasConfigured, pixFeeRule } from "@/lib/asaas.server";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

/** Taxas do Pix da conta Asaas, para o previsto líquido do Painel financeiro (só administrador). */
export const Route = createFileRoute("/api/billing/asaas/fees")({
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
        if (!asaasConfigured()) return json({ configured: false });
        try {
          return json({ configured: true, pix: await pixFeeRule() });
        } catch (e) {
          return json({ configured: true, error: (e as Error).message });
        }
      },
    },
  },
});
