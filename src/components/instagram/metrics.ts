/** Métricas importadas do Instagram (nomes da API) e rótulos em português. */
export type IgMetrics = Partial<
  Record<"views" | "reach" | "likes" | "comments" | "saved" | "shares" | "total_interactions" | "follows" | "profile_visits" | "replies", number>
>;
export const IG_METRIC_LABEL: [keyof IgMetrics, string][] = [
  ["views", "Visualizações"],
  ["reach", "Alcance"],
  ["likes", "Curtidas"],
  ["comments", "Comentários"],
  ["saved", "Salvamentos"],
  ["shares", "Compartilhamentos"],
  ["total_interactions", "Interações"],
  ["follows", "Seguidores ganhos"],
  ["profile_visits", "Visitas ao perfil"],
];
export const PRODUCT_LABEL: Record<string, string> = { FEED: "Feed", REELS: "Reels", STORY: "Story", AD: "Anúncio" };
export const mediaKind = (productType?: string | null, mediaType?: string | null) =>
  mediaType === "CAROUSEL_ALBUM" ? "Carrossel" : PRODUCT_LABEL[productType ?? ""] ?? "Feed";
export const fmtNum = (v?: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR"));
export const fmtWhen = (v?: string | null) =>
  v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
