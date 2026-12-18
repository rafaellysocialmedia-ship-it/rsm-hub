import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { metaAuthorizeUrl, metaConfigured } from "@/lib/meta-ads.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Administrador pede o endereço do login do Facebook para conectar o Meta Ads da agência. */
export const Route = createFileRoute("/api/meta-ads/connect-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!metaConfigured()) {
          return json({ error: "O app da Meta ainda não está configurado no servidor (META_APP_ID e META_APP_SECRET)." }, 503);
        }
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const sb = supabaseAs(token);
        const { data: state, error } = await sb.rpc("meta_begin_connect" as never);
        if (error || !state) return json({ error: error?.message ?? "Não foi possível iniciar a conexão." }, 403);
        return json({ url: metaAuthorizeUrl(new URL(request.url).origin, state as unknown as string) });
      },
    },
  },
});
