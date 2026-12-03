import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { encryptToken, exchangeCode, getProfile, IgError } from "@/lib/instagram.server";

/**
 * Volta do login do Instagram. Troca o código pelo token longo (60 dias), confere se a conta é
 * profissional, criptografa o token e guarda no banco. Nada disso passa pelo navegador.
 */
export const Route = createFileRoute("/api/integrations/instagram/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const origin = url.origin;
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code");
        const sb = supabaseAs();
        const { data: clientId } = await sb.rpc("ig_state_client", { _state: state });
        const back = (status: string, reason?: string) => {
          const dest = clientId
            ? `/clientes/${clientId}?tab=settings&secao=integrations&ig=${status}${reason ? `&motivo=${encodeURIComponent(reason)}` : ""}`
            : `/clientes?ig=${status}`;
          return new Response(null, { status: 302, headers: { Location: origin + dest, "Cache-Control": "no-store" } });
        };
        if (!clientId) return back("erro", "expirado");
        if (url.searchParams.get("error") || !code) {
          return back("erro", url.searchParams.get("error_reason") === "user_denied" ? "negado" : "cancelado");
        }
        try {
          const long = await exchangeCode(origin, code);
          const profile = await getProfile(long.access_token);
          const type = (profile.account_type ?? "").toUpperCase();
          if (type && !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(type)) return back("erro", "pessoal");
          const tokenEnc = await encryptToken(long.access_token);
          const { error } = await sb.rpc("ig_complete_connect", {
            _state: state,
            _profile: profile as never,
            _token_enc: tokenEnc,
            _expires_in: long.expires_in,
            _origin: origin,
          });
          if (error) return back("erro", "expirado");
          return back("ok");
        } catch (e) {
          console.error("[instagram-callback]", e instanceof IgError ? `${e.code} ${e.message}` : e);
          const msg = e instanceof Error ? e.message : "";
          if (/tester|testador|not.*(authorized|allowed)|insufficient developer role/i.test(msg)) return back("erro", "testador");
          return back("erro", "falha");
        }
      },
    },
  },
});
