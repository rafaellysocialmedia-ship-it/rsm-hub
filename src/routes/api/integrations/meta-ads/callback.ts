import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { encryptToken } from "@/lib/instagram.server";
import { MetaError, metaExchangeCode, metaMe } from "@/lib/meta-ads.server";

/** Volta do login do Facebook: troca o código pelo token longo, cifra e guarda. Nada passa pelo navegador. */
export const Route = createFileRoute("/api/integrations/meta-ads/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const origin = url.origin;
        const back = (status: string, reason?: string) =>
          new Response(null, {
            status: 302,
            headers: {
              Location: `${origin}/trafego?meta=${status}${reason ? `&motivo=${encodeURIComponent(reason)}` : ""}`,
              "Cache-Control": "no-store",
            },
          });
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code");
        if (url.searchParams.get("error") || !code) {
          return back("erro", url.searchParams.get("error_reason") === "user_denied" ? "negado" : "cancelado");
        }
        try {
          const long = await metaExchangeCode(origin, code);
          const me = await metaMe(long.access_token);
          const { data: ok, error } = await supabaseAs().rpc("meta_complete_connect" as never, {
            _state: state,
            _token_enc: await encryptToken(long.access_token),
            _user_id: me.id,
            _user_name: me.name ?? null,
            _expires_at: new Date(Date.now() + long.expires_in * 1000).toISOString(),
          } as never);
          if (error || !ok) return back("erro", "expirado");
          return back("ok");
        } catch (e) {
          console.error("[meta-ads-callback]", e instanceof MetaError ? `${e.code} ${e.message}` : e);
          return back("erro", "falha");
        }
      },
    },
  },
});
