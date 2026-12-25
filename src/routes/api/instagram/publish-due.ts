import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { Budget, decryptToken, igConfigured, IgError } from "@/lib/instagram.server";
import { fbPagesConfigured, friendlyFbError, planFacebook, publishToPage } from "@/lib/facebook-pages.server";
import {
  buildCaption,
  containerStatus,
  containerStatusDetail,
  createCarouselParent,
  createContainer,
  friendlyIgError,
  planPublish,
  publishContainer,
  type PublishFile,
} from "@/lib/instagram-publish.server";

type Item = {
  post_id: string;
  client_id: string;
  format: string | null;
  caption: string | null;
  hashtags: string | null;
  approved: boolean;
  ig_user_id: string | null;
  connection_ok: boolean;
  token_enc: string | null;
  container_id: string | null;
  files: { path: string; mime: string | null }[];
};

type FbItem = {
  post_id: string;
  client_id: string;
  format: string | null;
  caption: string | null;
  hashtags: string | null;
  approved: boolean;
  page_id: string | null;
  token_enc: string | null;
  files: { path: string; mime: string | null }[];
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Rodada da publicação automática (Lote 21), chamada pelo banco a cada 5 minutos com a chave interna.
 * Só publica posts Agendados, com aprovação do cliente e com a chave do cliente ligada.
 */
export const Route = createFileRoute("/api/instagram/publish-due")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => ({}))) as { key?: string };
        const { data: ok } = await supabaseAdmin.rpc("ig_publish_check_key" as never, { _key: body.key ?? "" } as never);
        if (!ok) return new Response("Forbidden", { status: 403 });
        const budget = new Budget(40);
        const results: { post_id: string; result: string }[] = [];
        let items: Item[] = [];
        if (igConfigured()) {
          const { data, error } = await supabaseAdmin.rpc("ig_publish_claim" as never, { _limit: 4 } as never);
          if (error) return json({ error: error.message }, 500);
          items = (data as unknown as Item[]) ?? [];
        }

        const finish = async (id: string, okFlag: boolean, mediaId: string | null, permalink: string | null, err: string | null) => {
          await supabaseAdmin.rpc("ig_publish_result" as never, {
            _post_id: id, _ok: okFlag, _media_id: mediaId, _permalink: permalink, _error: err,
          } as never);
          results.push({ post_id: id, result: okFlag ? "published" : `failed: ${err}` });
        };

        for (const it of items) {
          try {
            if (!it.approved) throw new Error("O post está Agendado, mas esta versão não foi aprovada pelo cliente nem agendada por uma administradora.");
            if (!it.connection_ok || !it.token_enc || !it.ig_user_id)
              throw new Error("O Instagram do cliente não está conectado (ou a conexão expirou). Reconecte na ficha do cliente.");
            const token = await decryptToken(it.token_enc);

            let containerId = it.container_id;
            if (!containerId) {
              const files: PublishFile[] = [];
              const kind = planPublish(it.format, it.files.map((f) => ({ url: "", mime: f.mime ?? "" })));
              for (const f of it.files) {
                const { data: s, error: se } = await supabaseAdmin.storage.from("post-files").createSignedUrl(f.path, 3600);
                if (se || !s) throw new Error("Não foi possível preparar o arquivo do post para o Instagram.");
                files.push({ url: s.signedUrl, mime: f.mime ?? "" });
              }
              const c = await createContainer(it.ig_user_id, token, kind, files, buildCaption(it.caption, it.hashtags), budget);
              containerId = c.id;
              if (c.hasVideo) {
                await supabaseAdmin.rpc("ig_publish_wait" as never, { _post_id: it.post_id, _container_id: c.id } as never);
              }
            }
            // carrossel com vídeo: espera todos os itens e então monta o carrossel
            if (containerId.startsWith("children:")) {
              const kids = containerId.slice(9).split(",");
              let ready = true;
              for (const k of kids) {
                const ks = await containerStatus(k, token, budget);
                if (ks === "ERROR" || ks === "EXPIRED") throw new Error("O Instagram não conseguiu processar um dos vídeos do carrossel.");
                if (ks !== "FINISHED") ready = false;
              }
              if (!ready) {
                results.push({ post_id: it.post_id, result: "processing" });
                continue;
              }
              containerId = await createCarouselParent(it.ig_user_id, token, kids, buildCaption(it.caption, it.hashtags), budget);
              await supabaseAdmin.rpc("ig_publish_wait" as never, { _post_id: it.post_id, _container_id: containerId } as never);
            }
            // vídeo: espera o Instagram terminar de processar (segue na próxima rodada se ainda não terminou)
            const det = await containerStatusDetail(containerId, token, budget);
            const st = det.code;
            console.log("ig publish: container", it.post_id, containerId, st, det.text, det.hasCode ? "" : "(sem status_code)");
            if (st === "ERROR" || st === "EXPIRED")
              throw new Error(`O Instagram não conseguiu processar a mídia do post.${det.text ? ` (${det.text})` : ""}`);
            if (st !== "FINISHED") {
              // Não espera para sempre: foto deve ficar pronta em segundos, vídeo em alguns minutos.
              const { data: job } = await supabaseAdmin
                .from("post_autopublish" as never)
                .select("started_at")
                .eq("post_id", it.post_id)
                .maybeSingle();
              const started = (job as { started_at: string | null } | null)?.started_at;
              const limitMin = it.files.some((f) => (f.mime ?? "").startsWith("video/")) ? 60 : 20;
              if (started && Date.now() - new Date(started).getTime() > limitMin * 60_000) {
                throw new Error(
                  `O Instagram não terminou de preparar a mídia em ${limitMin} minutos (status: ${st}${det.text ? `, ${det.text}` : ""}). Use "Tentar de novo".`,
                );
              }
              await supabaseAdmin.rpc("ig_publish_wait" as never, { _post_id: it.post_id, _container_id: containerId } as never);
              results.push({ post_id: it.post_id, result: "processing" });
              continue;
            }
            const pub = await publishContainer(it.ig_user_id, token, containerId, budget);
            await finish(it.post_id, true, pub.mediaId, pub.permalink, null);
          } catch (e) {
            await finish(it.post_id, false, null, null, e instanceof IgError ? friendlyIgError(e) : (e as Error).message);
          }
        }
        // Página do Facebook (depois do Instagram, na mesma rodada)
        if (fbPagesConfigured()) {
          const { data: fbData, error: fbErr } = await supabaseAdmin.rpc("fb_publish_claim" as never, { _limit: 4 } as never);
          if (fbErr) console.error("fb publish: claim", fbErr.message);
          for (const it of ((fbData as unknown as FbItem[]) ?? [])) {
            const done = async (okFlag: boolean, id: string | null, link: string | null, err: string | null) => {
              await supabaseAdmin.rpc("fb_publish_result" as never, {
                _post_id: it.post_id, _ok: okFlag, _fb_post_id: id, _permalink: link, _error: err,
              } as never);
              results.push({ post_id: it.post_id, result: okFlag ? "fb published" : `fb failed: ${err}` });
            };
            try {
              if (!it.approved) throw new Error("O post está Agendado, mas esta versão não foi aprovada pelo cliente nem agendada por uma administradora.");
              if (!it.token_enc || !it.page_id) throw new Error("A Página do Facebook do cliente não está conectada. Reconecte na ficha do cliente.");
              const kind = planFacebook(it.format, it.files.map((f) => ({ mime: f.mime ?? "" })));
              const files: { url: string; mime: string }[] = [];
              for (const f of it.files) {
                const { data: s, error: se } = await supabaseAdmin.storage.from("post-files").createSignedUrl(f.path, 3600);
                if (se || !s) throw new Error("Não foi possível preparar o arquivo do post para o Facebook.");
                files.push({ url: s.signedUrl, mime: f.mime ?? "" });
              }
              const token = await decryptToken(it.token_enc);
              const r = await publishToPage(it.page_id, token, kind, files, buildCaption(it.caption, it.hashtags), budget);
              await done(true, r.id, r.permalink, null);
            } catch (e) {
              if (e instanceof IgError && e.code === 190)
                await supabaseAdmin.rpc("fb_mark_page_error" as never, { _client_id: it.client_id, _error: e.message } as never);
              await done(false, null, null, friendlyFbError(e));
            }
          }
        }
        return json({ processed: results.length, results });
      },
    },
  },
});
