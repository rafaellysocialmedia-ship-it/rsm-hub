/**
 * Publicação de conteúdo no Instagram (Content Publishing API, Instagram Login) — Lote 21.
 * Fluxo: cria o container (imagem, carrossel ou Reels) → espera o processamento do vídeo → publica
 * → busca o link. O status do post só vira "Publicado" com a confirmação do Instagram.
 */
import { IG_GRAPH, IG_VERSION, IgError, igFetch, type Budget } from "@/lib/instagram.server";

export type PublishFile = { url: string; mime: string };
export type PublishKind = "IMAGE" | "CAROUSEL" | "REELS" | "STORY";

const base = `${IG_GRAPH}/${IG_VERSION}`;
const isVideo = (m: string) => m.startsWith("video/");
const isImage = (m: string) => m.startsWith("image/");

/** Traduz os erros mais comuns da Meta para português. */
export function friendlyIgError(e: unknown): string {
  if (!(e instanceof IgError)) return (e as Error)?.message || "Erro desconhecido ao publicar.";
  const m = e.message || "";
  if (e.code === 190) return "A conexão com o Instagram expirou. Reconecte a conta do cliente.";
  if (e.code === 10 || e.code === 200 || /permission/i.test(m))
    return "A conta não deu permissão de publicação. Reconecte o Instagram do cliente marcando \"publicar conteúdo\" (e o app precisa estar aprovado pela Meta).";
  if (e.code === 9 || /limit/i.test(m)) return "O Instagram limitou as publicações desta conta (máx. 100 por dia). Tente mais tarde.";
  if (/aspect ratio|ratio/i.test(m)) return "Proporção da imagem não aceita pelo Instagram (use entre 4:5 e 1.91:1).";
  if (/format|jpeg|jpg/i.test(m)) return "Formato de arquivo não aceito. Imagens precisam ser JPEG; vídeos, MP4.";
  return `O Instagram recusou: ${m}`;
}

/** Decide o tipo de publicação pelo formato do post e pelos arquivos. Lança erro legível se não der. */
export function planPublish(format: string | null, files: PublishFile[]): PublishKind {
  const f = (format ?? "").toLowerCase();
  if (!files.length) throw new Error("O post não tem arte ou vídeo anexado.");
  if (f.includes("stor")) {
    // Cada Story é uma tela: um arquivo por post (imagem JPEG ou vídeo).
    if (files.length !== 1) throw new Error("Story precisa de exatamente 1 arquivo. Para várias telas, crie um post de Story para cada uma.");
    const one = files[0];
    if (isVideo(one.mime)) return "STORY";
    if (!isImage(one.mime)) throw new Error("O Story precisa ser uma imagem JPEG ou um vídeo.");
    if (!/jpe?g/i.test(one.mime)) throw new Error("O Instagram só aceita imagens JPEG na publicação automática. Exporte o Story em JPG e troque no post.");
    return "STORY";
  }
  if (f.includes("reel")) {
    if (files.length !== 1 || !isVideo(files[0].mime)) throw new Error("Reels precisa de exatamente 1 vídeo (MP4).");
    return "REELS";
  }
  const bad = files.find((x) => !isImage(x.mime) && !isVideo(x.mime));
  if (bad) throw new Error("Há um arquivo que não é imagem nem vídeo no post.");
  const png = files.find((x) => isImage(x.mime) && !/jpe?g/i.test(x.mime));
  if (png) throw new Error("O Instagram só aceita imagens JPEG na publicação automática. Exporte a arte em JPG e troque no post.");
  if (files.length === 1) {
    if (isVideo(files[0].mime)) return "REELS";
    return "IMAGE";
  }
  if (files.length > 10) throw new Error("Carrossel com mais de 10 arquivos.");
  return "CAROUSEL";
}

type Created = { id: string };

/** Cria o container principal. Devolve o id e se precisa esperar processamento (vídeo). */
export async function createContainer(
  igUserId: string,
  token: string,
  kind: PublishKind,
  files: PublishFile[],
  caption: string,
  budget: Budget,
): Promise<{ id: string; hasVideo: boolean }> {
  const post = (params: Record<string, string>) =>
    igFetch<Created>(`${base}/${igUserId}/media`, budget, {
      method: "POST",
      body: new URLSearchParams({ ...params, access_token: token }),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  if (kind === "IMAGE") return { id: (await post({ image_url: files[0].url, caption })).id, hasVideo: false };
  if (kind === "STORY") {
    // Story não tem legenda na API: o texto fica só na arte.
    const video = isVideo(files[0].mime);
    const c = await post(video ? { media_type: "STORIES", video_url: files[0].url } : { media_type: "STORIES", image_url: files[0].url });
    return { id: c.id, hasVideo: video };
  }
  if (kind === "REELS")
    return { id: (await post({ media_type: "REELS", video_url: files[0].url, caption, share_to_feed: "true" })).id, hasVideo: true };
  const children: string[] = [];
  for (const f of files) {
    const c = isVideo(f.mime)
      ? await post({ media_type: "VIDEO", video_url: f.url, is_carousel_item: "true" })
      : await post({ image_url: f.url, is_carousel_item: "true" });
    children.push(c.id);
  }
  const hasVideo = files.some((f) => isVideo(f.mime));
  // com vídeo, os itens precisam terminar de processar antes de montar o carrossel: guarda os filhos
  if (hasVideo) return { id: `children:${children.join(",")}`, hasVideo: true };
  return { id: await createCarouselParent(igUserId, token, children, caption, budget), hasVideo: false };
}

export async function createCarouselParent(igUserId: string, token: string, children: string[], caption: string, budget: Budget) {
  const r = await igFetch<Created>(`${base}/${igUserId}/media`, budget, {
    method: "POST",
    body: new URLSearchParams({ media_type: "CAROUSEL", children: children.join(","), caption, access_token: token }),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  return r.id;
}

export async function containerStatus(containerId: string, token: string, budget: Budget) {
  const r = await igFetch<{ status_code?: string; status?: string }>(
    `${base}/${containerId}?${new URLSearchParams({ fields: "status_code,status", access_token: token })}`,
    budget,
  );
  return (r.status_code ?? "IN_PROGRESS").toUpperCase();
}

/** Mesmo que containerStatus, mas devolve também o texto de status do Instagram (para diagnóstico). */
export async function containerStatusDetail(containerId: string, token: string, budget: Budget) {
  const r = await igFetch<{ status_code?: string; status?: string }>(
    `${base}/${containerId}?${new URLSearchParams({ fields: "status_code,status", access_token: token })}`,
    budget,
  );
  return { code: (r.status_code ?? "").toUpperCase() || "IN_PROGRESS", text: r.status ?? "", hasCode: !!r.status_code };
}

export async function publishContainer(igUserId: string, token: string, containerId: string, budget: Budget) {
  const r = await igFetch<Created>(`${base}/${igUserId}/media_publish`, budget, {
    method: "POST",
    body: new URLSearchParams({ creation_id: containerId, access_token: token }),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  let permalink: string | null = null;
  try {
    const m = await igFetch<{ permalink?: string }>(
      `${base}/${r.id}?${new URLSearchParams({ fields: "permalink", access_token: token })}`,
      budget,
    );
    permalink = m.permalink ?? null;
  } catch {
    // publicado; o link chega na próxima importação do Instagram
  }
  return { mediaId: r.id, permalink };
}

/** Legenda final: texto do editor (sem HTML) + hashtags. */
export function buildCaption(html: string | null, hashtags: string | null) {
  const text = (html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const tags = (hashtags ?? "").trim();
  return [text, tags && !text.includes(tags) ? tags : ""].filter(Boolean).join("\n\n").slice(0, 2200);
}
