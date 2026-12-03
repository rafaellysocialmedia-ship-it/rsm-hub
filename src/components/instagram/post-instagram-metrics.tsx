import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fmtNum, fmtWhen, IG_METRIC_LABEL, mediaKind, type IgMetrics } from "./metrics";

/** Métricas importadas do Instagram para um post do RSM, com a data da última atualização. */
export function PostInstagramMetrics({ postId }: { postId: string }) {
  const q = useQuery({
    queryKey: ["post-instagram-metrics", postId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("instagram_media")
        .select("id, permalink, metrics, metrics_updated_at, media_type, media_product_type, posted_at")
        .eq("post_id", postId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const m = q.data;
  if (!m) return null;
  const x = (m.metrics ?? {}) as IgMetrics;
  const shown = IG_METRIC_LABEL.filter(([k]) => x[k] != null);
  return (
    <section aria-label="Métricas do Instagram" className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Instagram className="h-4 w-4" aria-hidden /> Métricas do Instagram · {mediaKind(m.media_product_type, m.media_type)}
        </p>
        {m.permalink && (
          <a href={m.permalink} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs underline">
            Ver no Instagram <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
      </div>
      {shown.length ? (
        <dl className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-5">
          {shown.map(([k, label]) => (
            <div key={k} className="rounded-md bg-muted/50 p-2">
              <dt className="text-[11px] text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{fmtNum(x[k])}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">A Meta ainda não liberou as métricas deste post (pode levar até 48 h).</p>
      )}
      <p className="text-xs text-muted-foreground">
        Publicado {fmtWhen(m.posted_at)} · atualizado {fmtWhen(m.metrics_updated_at)}. Alguns números são estimados pela Meta.
      </p>
    </section>
  );
}
