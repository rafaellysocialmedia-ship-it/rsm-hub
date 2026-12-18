import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptToken } from "@/lib/instagram.server";
import { listAdAccounts, MetaError, metaConfigured } from "@/lib/meta-ads.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Lista as contas de anúncios que o login da agência enxerga, para ligar cada uma a um cliente. */
export const Route = createFileRoute("/api/meta-ads/accounts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!metaConfigured()) return json({ error: "O app da Meta ainda não está configurado no servidor." }, 503);
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const sb = supabaseAs(token);
        const { data: status } = await sb.rpc("meta_ads_status" as never);
        if (!status) return json({ error: "Seu perfil não acessa o Tráfego." }, 403);
        const { data: enc } = await supabaseAdmin.rpc("meta_ads_token_enc" as never);
        if (!enc) return json({ error: "A Meta ainda não foi conectada." }, 409);
        try {
          const accounts = await listAdAccounts(await decryptToken(enc as unknown as string));
          return json({ accounts });
        } catch (e) {
          console.error("[meta-ads-accounts]", e instanceof MetaError ? `${e.code} ${e.message}` : e);
          return json({ error: "A Meta recusou a consulta. Reconecte a conta." }, 502);
        }
      },
    },
  },
});
