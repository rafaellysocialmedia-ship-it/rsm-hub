import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import {
  accountDaily,
  Budget,
  decryptToken,
  encryptToken,
  getProfile,
  igConfigured,
  IgError,
  listMedia,
  listStories,
  mediaInsights,
  refreshToken,
  type IgMedia,
} from "@/lib/instagram.server";

type Work = {
  connection_id: string;
  client_id: string;
  ig_user_id: string;
  username: string | null;
  token_enc: string;
  token_expires_at: string;
  needs_refresh: boolean;
  backfill: boolean;
  known: Record<string, boolean>;
  daily_until: string | null;
};

const DAY = 86400 * 1000;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Rodada de importação, chamada pelo banco (pg_cron + pg_net) com a chave interna.
 * Cada post só é consultado quando está "devido" (6 h / 1 dia / 1 semana conforme a idade).
 * O Worker tem limite de chamadas por execução: se sobrar trabalho, pede outra rodada.
 */
export const Route = createFileRoute("/api/instagram/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!igConfigured()) return json({ skipped: "not_configured" });
        const body = (await request.json().catch(() => ({}))) as { key?: string; connection_id?: string | null };
        const key = String(body.key ?? "");
        if (key.length < 20) return new Response("Forbidden", { status: 403 });
        const sb = supabaseAs();
        const origin = new URL(request.url).origin;
        const { data, error } = await sb.rpc("ig_sync_work", { _key: key, _connection_id: body.connection_id ?? undefined });
        if (error) return new Response("Forbidden", { status: 403 });
        const work = (data as unknown as Work[]) ?? [];
        // Limite de subrequisições do Worker: reserva 3 para o banco por conexão.
        const budget = new Budget(40 - 3 * work.length);
        const results: unknown[] = [];

        for (const w of work) {
          const payload: Record<string, unknown> = { connection_id: w.connection_id };
          let remaining = 0;
          try {
            let token = await decryptToken(w.token_enc);
            if (w.needs_refresh) {
              // Renovação recusada (ex.: token com menos de 24 h) não derruba a conexão enquanto o token atual vale:
              // segue com ele e tenta de novo na próxima rodada.
              try {
                const r = await refreshToken(token, budget);
                token = r.access_token;
                payload.token = { enc: await encryptToken(r.access_token), expires_in: r.expires_in };
              } catch (e) {
                if (new Date(w.token_expires_at).getTime() <= Date.now()) throw e;
                console.warn("[instagram-sync] renovação adiada", e instanceof IgError ? `${e.code} ${e.message}` : e);
                payload.refresh_error = e instanceof Error ? e.message.slice(0, 200) : "falha";
              }
            }
            payload.profile = await getProfile(token, budget);

            const since = new Date(Date.now() - 90 * DAY);
            const feed = await listMedia(token, since, budget);
            let stories: IgMedia[] = [];
            if (budget.left > 6) stories = await listStories(token, budget).catch(() => []);
            const all = [...stories, ...feed];

            // Devidos: novos ou com next_sync vencido. Mais recentes primeiro.
            const due = all.filter((m) => w.known[m.id] !== false);
            const media: Record<string, unknown>[] = [];
            for (const m of all) {
              const row: Record<string, unknown> = {
                id: m.id,
                media_type: m.media_type,
                media_product_type: m.media_product_type ?? "FEED",
                caption: m.caption ?? null,
                permalink: m.permalink ?? null,
                thumbnail_url: m.thumbnail_url ?? (m.media_type === "VIDEO" ? null : m.media_url) ?? null,
                timestamp: m.timestamp,
              };
              if (due.includes(m) && budget.left > 6) {
                try {
                  row.metrics = await mediaInsights(token, m, budget);
                } catch (e) {
                  if (e instanceof IgError && e.fatal) throw e;
                  // Story com menos de 5 pessoas ou métrica indisponível: guarda vazio e segue.
                  row.metrics = {};
                }
              } else if (due.includes(m)) {
                remaining++;
              }
              media.push(row);
            }
            payload.media = media;

            // Conta por dia: na 1ª vez, 90 dias (alcance) e 30 dias (views); depois, os últimos 3 dias.
            const to = new Date();
            const from = w.daily_until ? new Date(new Date(w.daily_until).getTime() - 2 * DAY) : new Date(Date.now() - 90 * DAY);
            const daily: unknown[] = [];
            for (let end = to; end > from && budget.left > 4; end = new Date(end.getTime() - 30 * DAY)) {
              const start = new Date(Math.max(from.getTime(), end.getTime() - 30 * DAY));
              const viewDays = end.getTime() > Date.now() - 31 * DAY ? Math.min(30, budget.left - 4) : 0;
              daily.push(...(await accountDaily(token, w.ig_user_id, start, end, budget, viewDays)));
            }
            payload.daily = daily;
            payload.backfill_done = remaining === 0;
          } catch (e) {
            const ig = e instanceof IgError ? e : null;
            if (ig?.code === -1) {
              remaining++;
            } else {
              payload.error = { fatal: !!ig?.fatal, code: ig?.code ?? null, message: e instanceof Error ? e.message : "Erro" };
              console.error("[instagram-sync]", w.username, ig?.code, e instanceof Error ? e.message : e);
            }
          }
          const { data: saved, error: e2 } = await sb.rpc("ig_sync_save", { _key: key, _payload: payload as never });
          if (e2) console.error("[instagram-sync] save", e2.message);
          if (remaining > 0 && !payload.error) {
            await sb.rpc("ig_continue", { _key: key, _connection_id: w.connection_id, _origin: origin });
          }
          results.push({ username: w.username, saved, remaining, calls: budget.used });
          if (budget.left < 8) break;
        }
        return json({ ok: true, results });
      },
    },
  },
});
