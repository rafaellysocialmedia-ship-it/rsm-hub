import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Link2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { fmtNum, fmtWhen, mediaKind, type IgMetrics } from "./metrics";

const plain = (t?: string | null) => (t ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

/**
 * "Confirmar vínculo": posts do Instagram que podem ser de um post do RSM (1 clique para confirmar).
 * "Publicado fora do RSM": posts do Instagram sem post no RSM, para não sumirem do relatório.
 */
export function LinkReview({ clientId }: { clientId?: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["instagram-link-review", clientId ?? "all"],
    queryFn: async () => {
      let req = supabase
        .from("instagram_media")
        .select("id, client_id, link_status, suggested_post_id, caption, permalink, thumbnail_url, posted_at, media_type, media_product_type, metrics, metrics_updated_at")
        .in("link_status", ["suggested", "external"])
        .neq("media_product_type", "STORY")
        .order("posted_at", { ascending: false })
        .limit(60);
      if (clientId) req = req.eq("client_id", clientId);
      const { data, error } = await req;
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((m) => m.suggested_post_id).filter(Boolean))] as string[];
      const posts = ids.length
        ? (await supabase.from("posts").select("id, title, scheduled_date, scheduled_time").in("id", ids)).data ?? []
        : [];
      return { media: data ?? [], posts: new Map(posts.map((p) => [p.id, p])) };
    },
  });
  const confirm = useMutation({
    mutationFn: async ({ mediaId, postId }: { mediaId: string; postId: string | null }) => {
      const { error } = await supabase.rpc("ig_confirm_link", { _media_id: mediaId, _post_id: postId });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.postId ? "Vínculo confirmado" : "Marcado como publicado fora do RSM");
      void qc.invalidateQueries({ queryKey: ["instagram-link-review"] });
      void qc.invalidateQueries({ queryKey: ["instagram-media-count"] });
      void qc.invalidateQueries({ queryKey: ["post-metrics"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const suggested = (q.data?.media ?? []).filter((m) => m.link_status === "suggested");
  const external = (q.data?.media ?? []).filter((m) => m.link_status === "external");
  if (!suggested.length && !external.length) return null;

  return (
    <div className="space-y-4">
      {suggested.length > 0 && (
        <section aria-labelledby="confirm-link" className="rounded-lg border border-amber-300 bg-amber-50/60 p-3 dark:bg-amber-950/20">
          <h3 id="confirm-link" className="text-sm font-semibold">Confirmar vínculo ({suggested.length})</h3>
          <p className="text-xs text-muted-foreground">Encontramos um post do RSM parecido, mas sem certeza. Confirme com 1 clique.</p>
          <ul className="mt-2 space-y-2">
            {suggested.map((m) => {
              const p = m.suggested_post_id ? q.data?.posts.get(m.suggested_post_id) : null;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-2 text-sm">
                  {m.thumbnail_url && <img src={m.thumbnail_url} alt="" className="h-12 w-12 rounded object-cover" loading="lazy" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <strong>Instagram:</strong> {plain(m.caption).slice(0, 80) || "Sem legenda"}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {mediaKind(m.media_product_type, m.media_type)} · {fmtWhen(m.posted_at)}
                      {p && ` → RSM: “${p.title}” (${p.scheduled_date?.split("-").reverse().join("/")}${p.scheduled_time ? ` ${p.scheduled_time.slice(0, 5)}` : ""})`}
                    </p>
                  </div>
                  {m.permalink && (
                    <a href={m.permalink} target="_blank" rel="noreferrer" className="text-xs underline" aria-label="Abrir no Instagram">
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                  <Button size="sm" className="min-h-9" disabled={!p || confirm.isPending} onClick={() => confirm.mutate({ mediaId: m.id, postId: p!.id })}>
                    <Link2 className="mr-1.5 h-4 w-4" /> Confirmar vínculo
                  </Button>
                  <Button size="sm" variant="ghost" className="min-h-9" disabled={confirm.isPending} onClick={() => confirm.mutate({ mediaId: m.id, postId: null })}>
                    <X className="mr-1.5 h-4 w-4" /> Não é este
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {external.length > 0 && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Publicado fora do RSM ({external.length})</summary>
          <p className="mt-1 text-xs text-muted-foreground">Posts do Instagram sem post correspondente no RSM. Entram nos números do relatório.</p>
          <ul className="mt-2 divide-y text-sm">
            {external.map((m) => {
              const x = (m.metrics ?? {}) as IgMetrics;
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
                  {m.thumbnail_url && <img src={m.thumbnail_url} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{plain(m.caption).slice(0, 80) || "Sem legenda"}</p>
                    <p className="text-xs text-muted-foreground">
                      {mediaKind(m.media_product_type, m.media_type)} · {fmtWhen(m.posted_at)} · alcance {fmtNum(x.reach)} · views{" "}
                      {fmtNum(x.views)} · atualizado {fmtWhen(m.metrics_updated_at)}
                    </p>
                  </div>
                  {m.permalink && (
                    <a href={m.permalink} target="_blank" rel="noreferrer" className="text-xs underline">
                      Ver no Instagram
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
