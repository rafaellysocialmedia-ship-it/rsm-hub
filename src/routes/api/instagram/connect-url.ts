import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { authorizeUrl, igConfigured } from "@/lib/instagram.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Equipe pede o endereço de login do Instagram para conectar um cliente. */
export const Route = createFileRoute("/api/instagram/connect-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!igConfigured()) return json({ error: "O app do Instagram ainda não está configurado no servidor." }, 503);
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const { clientId, publish } = (await request.json().catch(() => ({}))) as { clientId?: string; publish?: boolean };
        if (!clientId) return json({ error: "Pedido inválido." }, 400);
        const sb = supabaseAs(token);
        const { data: state, error } = await sb.rpc("ig_begin_connect", { _client_id: clientId });
        if (error || !state) return json({ error: error?.message ?? "Não foi possível iniciar a conexão." }, 403);
        const origin = new URL(request.url).origin;
        return json({ url: authorizeUrl(origin, state as string, !!publish) });
      },
    },
  },
});
