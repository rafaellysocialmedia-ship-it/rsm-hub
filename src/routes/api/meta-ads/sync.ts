import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptToken } from "@/lib/instagram.server";
import { accountInsights, campaignStatuses, MetaError, metaConfigured, toDailyRows } from "@/lib/meta-ads.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Rodada de importação do Meta Ads: chamada pelo banco todo dia (chave interna) ou pela equipe
 * ("Atualizar agora"). Busca os últimos 35 dias de cada conta ligada a um cliente.
 */
export const Route = createFileRoute("/api/meta-ads/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!metaConfigured()) return json({ skipped: "not_configured" });
        const body = (await request.json().catch(() => ({}))) as { key?: string };
        let allowed = false;
        if (body.key) {
          const { data } = await supabaseAdmin.rpc("meta_ads_check_key" as never, { _key: body.key } as never);
          allowed = data === true;
        } else {
          const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
          if (token) {
            const { data } = await supabaseAs(token).rpc("meta_ads_status" as never);
            allowed = !!data;
          }
        }
        if (!allowed) return new Response("Forbidden", { status: 403 });

        const { data: enc } = await supabaseAdmin.rpc("meta_ads_token_enc" as never);
        if (!enc) return json({ skipped: "not_connected" });
        const { data: accounts } = await supabaseAdmin.from("client_ad_accounts").select("ad_account_id").eq("active", true);
        const until = new Date(Date.now() - 86400 * 1000);
        const since = new Date(Date.now() - 35 * 86400 * 1000);
        const rows: ReturnType<typeof toDailyRows> = [];
        const errors: string[] = [];
        let token = "";
        try {
          token = await decryptToken(enc as unknown as string);
        } catch {
          return json({ error: "token" }, 500);
        }
        for (const a of accounts ?? []) {
          try {
            const [ins, status] = await Promise.all([
              accountInsights(token, a.ad_account_id, ymd(since), ymd(until)),
              campaignStatuses(token, a.ad_account_id),
            ]);
            rows.push(...toDailyRows(a.ad_account_id, ins, status));
          } catch (e) {
            errors.push(`${a.ad_account_id}: ${e instanceof MetaError ? e.message : "falha"}`.slice(0, 200));
          }
        }
        const { data: saved, error } = await supabaseAdmin.rpc("meta_ads_save" as never, {
          _rows: rows,
          _error: errors.length ? errors.join(" | ").slice(0, 900) : null,
        } as never);
        if (error) return json({ error: error.message }, 500);
        return json({ accounts: accounts?.length ?? 0, rows: saved, errors: errors.length });
      },
    },
  },
});
