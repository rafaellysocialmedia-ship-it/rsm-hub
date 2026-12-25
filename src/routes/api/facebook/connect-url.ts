import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { fbAuthorizeUrl, fbPagesConfigured } from "@/lib/facebook-pages.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** GET: o servidor está pronto para o Facebook? POST: endereço do login do Facebook para ligar a Página de um cliente. */
export const Route = createFileRoute("/api/facebook/connect-url")({
  server: {
    handlers: {
      GET: async () => json({ configured: fbPagesConfigured() }),
      POST: async ({ request }) => {
        if (!fbPagesConfigured()) return json({ error: "O app da Meta ainda não está configurado no servidor." }, 503);
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const { clientId } = (await request.json().catch(() => ({}))) as { clientId?: string };
        if (!clientId) return json({ error: "Pedido inválido." }, 400);
        const { data: state, error } = await supabaseAs(token).rpc("fb_begin_connect" as never, { _client_id: clientId } as never);
        if (error || !state) return json({ error: error?.message ?? "Não foi possível iniciar a conexão." }, 403);
        return json({ url: fbAuthorizeUrl(new URL(request.url).origin, state as unknown as string) });
      },
    },
  },
});
