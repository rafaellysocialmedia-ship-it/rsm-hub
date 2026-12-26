/**
 * Página do Facebook: conexão (Login do Facebook) e publicação (Pages API). Só no servidor.
 * Usa o mesmo app da Meta do painel de anúncios (META_APP_ID / META_APP_SECRET) e a mesma chave
 * de criptografia dos tokens do Instagram.
 */
import { Budget, IgError, igFetch } from "@/lib/instagram.server";
import { FB_GRAPH, FB_VERSION, metaEnv } from "@/lib/meta-ads.server";

export const FB_PAGE_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"];
const base = `${FB_GRAPH}/${FB_VERSION}`;
const isVideo = (m: string) => m.startsWith("video/");
const isImage = (m: string) => m.startsWith("image/");

export function fbPagesConfigured() {
  const e = metaEnv();
  return !!(e.appId && e.appSecret && process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY);
}

export const fbRedirectUri = (origin: string) => `${origin}/api/integrations/facebook/callback`;

export function fbAuthorizeUrl(origin: string, state: string) {
  const p = new URLSearchParams({
    client_id: metaEnv().appId,
    redirect_uri: fbRedirectUri(origin),
    response_type: "code",
    scope: FB_PAGE_SCOPES.join(","),
    state,
  });
  return `https://www.facebook.com/${FB_VERSION}/dialog/oauth?${p.toString()}`;
}

/** Código do login → token longo do usuário (o token da Página tirado dele não expira). */
export async function fbExchangeCode(origin: string, code: string) {
  const { appId, appSecret } = metaEnv();
  const short = await igFetch<{ access_token: string }>(
    `${base}/oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: appSecret, redirect_uri: fbRedirectUri(origin), code })}`,
  );
  const long = await igFetch<{ access_token: string }>(
    `${base}/oauth/access_token?${new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: short.access_token,
    })}`,
  );
  return long.access_token;
}

export type FbPage = { id: string; name: string; picture: string | null; canPost: boolean; token: string };

/** Páginas que o usuário administra, com o token de cada uma. */
export async function fbListPages(userToken: string): Promise<FbPage[]> {
  const out: FbPage[] = [];
  let next: string | undefined = `${base}/me/accounts?${new URLSearchParams({
    fields: "id,name,access_token,tasks,picture{url}",
    limit: "100",
    access_token: userToken,
  })}`;
  for (let i = 0; next && i < 5; i++) {
    const r: {
      data: { id: string; name: string; access_token?: string; tasks?: string[]; picture?: { data?: { url?: string } } }[];
      paging?: { next?: string };
    } = await igFetch(next);
    for (const p of r.data ?? []) {
      if (!p.access_token) continue;
      const tasks = p.tasks ?? [];
      out.push({
        id: p.id,
        name: p.name,
        picture: p.picture?.data?.url ?? null,
        canPost: !tasks.length || tasks.includes("CREATE_CONTENT") || tasks.includes("MANAGE"),
        token: p.access_token,
      });
    }
    next = r.paging?.next;
  }
  return out;
}

export function friendlyFbError(e: unknown): string {
  if (!(e instanceof IgError)) return (e as Error)?.message || "Erro desconhecido ao publicar no Facebook.";
  const m = e.message || "";
  if (e.code === 190) return "A conexão com a Página do Facebook expirou. Reconecte a Página na ficha do cliente.";
  if (e.code === 10 || e.code === 200 || /permission/i.test(m))
    return "Sem permissão para publicar nesta Página. Reconecte a Página marcando todas as permissões (e o app precisa estar aprovado pela Meta).";
  if (e.code === 368 || /blocked|spam/i.test(m)) return "O Facebook bloqueou temporariamente as publicações desta Página. Tente mais tarde.";
  return `O Facebook recusou: ${m}`;
}

export type FbKind = "PHOTO" | "ALBUM" | "VIDEO" | "STORY_PHOTO" | "STORY_VIDEO";

/** Decide como publicar na Página pelo formato e pelos arquivos. */
export function planFacebook(format: string | null, files: { mime: string }[]): FbKind {
  const f = (format ?? "").toLowerCase();
  if (!files.length) throw new Error("O post não tem arte ou vídeo anexado.");
  const bad = files.find((x) => !isImage(x.mime) && !isVideo(x.mime));
  if (bad) throw new Error("Há um arquivo que não é imagem nem vídeo no post.");
  if (f.includes("stor")) {
    if (files.length !== 1) throw new Error("Story precisa de exatamente 1 arquivo.");
    return isVideo(files[0].mime) ? "STORY_VIDEO" : "STORY_PHOTO";
  }
  if (files.length === 1) return isVideo(files[0].mime) ? "VIDEO" : "PHOTO";
  if (files.some((x) => isVideo(x.mime)))
    throw new Error("O Facebook não publica carrossel misturando foto e vídeo pela API. Use só fotos, ou um vídeo por post.");
  if (files.length > 10) throw new Error("Carrossel com mais de 10 arquivos.");
  return "ALBUM";
}

const form = (params: Record<string, string>) => ({
  method: "POST",
  body: new URLSearchParams(params),
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
});

/** Publica na Página. Devolve o id do post e o link, quando o Facebook informa. */
export async function publishToPage(
  pageId: string,
  token: string,
  kind: FbKind,
  files: { url: string; mime: string }[],
  message: string,
  budget: Budget,
): Promise<{ id: string; permalink: string | null }> {
  let id: string;
  if (kind === "PHOTO") {
    const r = await igFetch<{ id: string; post_id?: string }>(`${base}/${pageId}/photos`, budget,
      form({ url: files[0].url, message, access_token: token }));
    id = r.post_id ?? r.id;
  } else if (kind === "ALBUM") {
    const media: string[] = [];
    for (const f of files) {
      const r = await igFetch<{ id: string }>(`${base}/${pageId}/photos`, budget,
        form({ url: f.url, published: "false", access_token: token }));
      media.push(r.id);
    }
    const params: Record<string, string> = { message, access_token: token };
    media.forEach((m, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: m })));
    id = (await igFetch<{ id: string }>(`${base}/${pageId}/feed`, budget, form(params))).id;
  } else if (kind === "VIDEO") {
    // O Facebook baixa o vídeo do link e processa sozinho; o post aparece quando terminar.
    id = (await igFetch<{ id: string }>(`${base}/${pageId}/videos`, budget,
      form({ file_url: files[0].url, description: message, access_token: token }))).id;
    return { id, permalink: `https://www.facebook.com/${pageId}/videos/${id}` };
  } else if (kind === "STORY_PHOTO") {
    const photo = await igFetch<{ id: string }>(`${base}/${pageId}/photos`, budget,
      form({ url: files[0].url, published: "false", access_token: token }));
    const r = await igFetch<{ post_id?: string; success?: boolean }>(`${base}/${pageId}/photo_stories`, budget,
      form({ photo_id: photo.id, access_token: token }));
    return { id: r.post_id ?? photo.id, permalink: null };
  } else {
    // Story em vídeo: começa o envio, manda o arquivo pelo link e conclui.
    const start = await igFetch<{ video_id: string; upload_url: string }>(`${base}/${pageId}/video_stories`, budget,
      form({ upload_phase: "start", access_token: token }));
    budget.take();
    const up = await fetch(start.upload_url, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: files[0].url } });
    if (!up.ok) throw new Error("O Facebook não conseguiu baixar o vídeo do Story.");
    const r = await igFetch<{ post_id?: string }>(`${base}/${pageId}/video_stories`, budget,
      form({ upload_phase: "finish", video_id: start.video_id, access_token: token }));
    return { id: r.post_id ?? start.video_id, permalink: null };
  }
  let permalink: string | null = null;
  try {
    const p = await igFetch<{ permalink_url?: string }>(
      `${base}/${id}?${new URLSearchParams({ fields: "permalink_url", access_token: token })}`, budget);
    permalink = p.permalink_url ?? null;
  } catch {
    // publicado; sem link
  }
  return { id, permalink };
}
