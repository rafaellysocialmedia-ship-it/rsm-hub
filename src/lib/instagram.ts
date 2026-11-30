/**
 * Regras da prévia do Instagram (Lote 7). Só exibição e avisos: nada aqui
 * bloqueia salvar, enviar ou aprovar.
 */

export const IG_CAPTION_LIMIT = 2200;
export const IG_HASHTAG_LIMIT = 30;
export const IG_CAPTION_FOLD = 125;
export const IG_REELS_MAX_SECONDS = 90;
/** Largura mínima recomendada pelo Instagram para fotos (px). */
export const IG_MIN_WIDTH = 1080;

export type IgKind = "feed" | "carrossel" | "reels" | "story";

export const IG_KIND_LABEL: Record<IgKind, string> = {
  feed: "Feed",
  carrossel: "Carrossel",
  reels: "Reels",
  story: "Story",
};

/** Proporções do feed: 1:1, 4:5 (retrato) e 1.91:1 (paisagem). */
export const FEED_RATIOS = [
  { key: "1:1", label: "1:1", value: 1 },
  { key: "4:5", label: "4:5", value: 4 / 5 },
  { key: "1.91:1", label: "1.91:1", value: 1.91 },
] as const;
export type FeedRatioKey = (typeof FEED_RATIOS)[number]["key"];

export const VERTICAL_RATIO = 9 / 16;

/** Formato do post no RSM → tipo de prévia. */
export function igKindOf(format: string | null | undefined, mediaCount = 0): IgKind {
  const f = (format ?? "").toLowerCase();
  if (f.includes("story")) return "story";
  if (f.includes("reels") || f.includes("vídeo") || f.includes("video") || f.includes("live")) return "reels";
  if (f.includes("carrossel") || mediaCount > 1) return "carrossel";
  return "feed";
}

/** Proporção do feed mais próxima da mídia (o Instagram corta para ela). */
export function closestFeedRatio(ratio: number | null | undefined): FeedRatioKey {
  if (!ratio || !Number.isFinite(ratio)) return "1:1";
  if (ratio <= 0.9) return "4:5";
  if (ratio >= 1.4) return "1.91:1";
  return "1:1";
}

/** Legenda do editor (HTML) → texto simples, preservando quebras de linha. */
export function captionText(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, "\n");
  let text: string;
  if (typeof DOMParser !== "undefined") {
    text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent ?? "";
  } else {
    text = withBreaks
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }
  return text.replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function hashtagsOf(text: string): string[] {
  return text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
}

/**
 * Texto final como aparece no Instagram: legenda + hashtags do campo próprio
 * (sem repetir as que já estão na legenda).
 */
export function fullCaption(captionHtml: string | null | undefined, hashtags: string | null | undefined) {
  const caption = captionText(captionHtml);
  const inCaption = new Set(hashtagsOf(caption).map((h) => h.toLowerCase()));
  const extra = hashtagsOf(hashtags ?? "").filter((h) => !inCaption.has(h.toLowerCase()));
  return [caption, extra.join(" ")].filter(Boolean).join("\n\n");
}

/** @ do Instagram a partir do que está na ficha (aceita @nome, nome ou link). */
export function normalizeHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = raw.trim();
  const fromUrl = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (fromUrl) v = fromUrl[1];
  v = v.replace(/^@+/, "").replace(/\/+$/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(v) ? v.toLowerCase() : null;
}

export type MediaMeta = {
  url: string;
  video: boolean;
  width?: number;
  height?: number;
  duration?: number;
  failed?: boolean;
};

export type IgWarning = { key: string; text: string };

/** Avisos úteis (não bloqueiam nada). */
export function igWarnings(kind: IgKind, caption: string, media: MediaMeta[]): IgWarning[] {
  const out: IgWarning[] = [];
  if (caption.length > IG_CAPTION_LIMIT) {
    out.push({
      key: "caption",
      text: `Legenda com ${caption.length.toLocaleString("pt-BR")} caracteres. O Instagram aceita até ${IG_CAPTION_LIMIT.toLocaleString("pt-BR")}.`,
    });
  }
  const tags = hashtagsOf(caption).length;
  if (tags > IG_HASHTAG_LIMIT) {
    out.push({ key: "hashtags", text: `${tags} hashtags. O Instagram aceita até ${IG_HASHTAG_LIMIT}.` });
  }
  media.forEach((m, i) => {
    if (!m.width || !m.height) return;
    const n = media.length > 1 ? ` (mídia ${i + 1})` : "";
    const ratio = m.width / m.height;
    if (kind === "reels" || kind === "story") {
      if (Math.abs(ratio - VERTICAL_RATIO) > 0.02) {
        out.push({
          key: `ratio-${i}`,
          text: `${m.video ? "Vídeo" : "Imagem"}${n} em ${m.width}×${m.height}, fora de 9:16. O Instagram vai cortar ou colocar bordas.`,
        });
      }
      if (kind === "reels" && m.video && m.duration && m.duration > IG_REELS_MAX_SECONDS) {
        out.push({
          key: `duration-${i}`,
          text: `Vídeo${n} com ${Math.round(m.duration)} s. Para Reels, o recomendado é até ${IG_REELS_MAX_SECONDS} s.`,
        });
      }
    } else if (!m.video) {
      if (ratio < 0.8 - 0.01 || ratio > 1.91 + 0.01) {
        out.push({
          key: `ratio-${i}`,
          text: `Imagem${n} em ${m.width}×${m.height}: o Instagram vai cortar para ${ratio < 1 ? "4:5" : "1.91:1"}.`,
        });
      }
    }
    if (!m.video && m.width < IG_MIN_WIDTH) {
      out.push({
        key: `res-${i}`,
        text: `Imagem${n} com ${m.width} px de largura. O ideal é pelo menos ${IG_MIN_WIDTH} px para não perder nitidez.`,
      });
    }
  });
  return out;
}
