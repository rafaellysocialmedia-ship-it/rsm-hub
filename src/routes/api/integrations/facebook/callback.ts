import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { encryptToken, IgError } from "@/lib/instagram.server";
import { fbExchangeCode } from "@/lib/facebook-pages.server";

/** Volta do login do Facebook: guarda o token do usuário cifrado e leva a equipe para escolher a Página. */
export const Route = createFileRoute("/api/integrations/facebook/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const origin = url.origin;
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code");
        const { data: cid } = await supabaseAdmin.rpc("fb_state_client" as never, { _state: state } as never);
        const clientId = cid as unknown as string | null;
        const back = (q: string) =>
          new Response(null, {
            status: 302,
            headers: {
              Location: origin + (clientId ? `/clientes/${clientId}?tab=integrations&${q}` : `/clientes`),
              "Cache-Control": "no-store",
            },
          });
        if (!clientId) return back("fb=erro&motivo=expirado");
        if (url.searchParams.get("error") || !code)
          return back(`fb=erro&motivo=${url.searchParams.get("error_reason") === "user_denied" ? "negado" : "cancelado"}`);
        try {
          const userToken = await fbExchangeCode(origin, code);
          const { data: ok } = await supabaseAdmin.rpc("fb_store_login" as never, {
            _state: state,
            _user_token_enc: await encryptToken(userToken),
          } as never);
          if (!ok) return back("fb=erro&motivo=expirado");
          return back(`fb=escolher&fbstate=${encodeURIComponent(state)}`);
        } catch (e) {
          console.error("[facebook-callback]", e instanceof IgError ? `${e.code} ${e.message}` : e);
          return back("fb=erro&motivo=falha");
        }
      },
    },
  },
});
