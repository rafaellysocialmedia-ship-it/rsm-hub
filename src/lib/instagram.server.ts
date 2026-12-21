/**
 * Instagram API with Instagram Login (Business Login for Instagram) — só no servidor.
 * O token longo nunca vai para o navegador: é criptografado aqui (AES-GCM) antes de ir ao banco.
 * Métrica "impressions" foi descontinuada pela Meta; usamos "views".
 */
export const IG_GRAPH = "https://graph.instagram.com";
export const IG_VERSION = "v25.0";
export const IG_SCOPES = ["instagram_business_basic", "instagram_business_manage_insights"];
/** Pedida só ao conectar um cliente com publicação automática ligada (Lote 21). */
export const IG_PUBLISH_SCOPE = "instagram_business_content_publish";

export function igEnv() {
  return {
    appId: process.env.INSTAGRAM_APP_ID ?? "",
    appSecret: process.env.INSTAGRAM_APP_SECRET ?? "",
    encKey: process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY ?? "",
  };
}
export function igConfigured() {
  const e = igEnv();
  return !!(e.appId && e.appSecret && e.encKey);
}

// Mesmo endereço já cadastrado no app "RSM Marketing" da Meta.
export const redirectUri = (origin: string) => `${origin}/api/integrations/instagram/callback`;

export function authorizeUrl(origin: string, state: string, publish = false) {
  const p = new URLSearchParams({
    client_id: igEnv().appId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: (publish ? [...IG_SCOPES, IG_PUBLISH_SCOPE] : IG_SCOPES).join(","),
    state,
    enable_fb_login: "0",
    force_authentication: "1",
  });
  return `https://www.instagram.com/oauth/authorize?${p.toString()}`;
}

// ---------- Criptografia do token ----------
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey() {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(igEnv().encKey));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptToken(token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(), enc.encode(token)));
  return `v1:${b64(iv)}:${b64(ct)}`;
}
export async function decryptToken(value: string) {
  const [v, iv, ct] = value.split(":");
  if (v !== "v1" || !iv || !ct) throw new Error("Token em formato desconhecido.");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(), unb64(ct));
  return dec.decode(pt);
}

// ---------- Chamadas à API ----------
export class IgError extends Error {
  constructor(
    message: string,
    public code?: number,
    public subcode?: number,
    public status?: number,
  ) {
    super(message);
  }
  /** Token inválido, expirado ou permissão retirada: a conexão precisa ser refeita. */
  get fatal() {
    return this.code === 190 || this.code === 10 && /permission/i.test(this.message);
  }
}

/** Contador de chamadas externas: o Worker tem limite de subrequisições por execução. */
export class Budget {
  used = 0;
  constructor(public max: number) {}
  get left() {
    return this.max - this.used;
  }
  take() {
    if (this.used >= this.max) throw new IgError("Limite de chamadas desta rodada atingido.", -1);
    this.used++;
  }
}

export async function igFetch<T>(url: string, budget?: Budget, init?: RequestInit): Promise<T> {
  budget?.take();
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number; error_subcode?: number };
    error_message?: string;
  } & T;
  if (!res.ok || body.error) {
    const e = body.error;
    throw new IgError(e?.message || body.error_message || `Erro ${res.status} na API do Instagram`, e?.code, e?.error_subcode, res.status);
  }
  return body;
}

export async function exchangeCode(origin: string, code: string) {
  const { appId, appSecret } = igEnv();
  const form = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(origin),
    code,
  });
  const short = await igFetch<{ access_token?: string; user_id?: string | number; data?: { access_token: string; user_id: string }[] }>(
    "https://api.instagram.com/oauth/access_token",
    undefined,
    { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } },
  );
  const shortToken = short.access_token ?? short.data?.[0]?.access_token;
  if (!shortToken) throw new IgError("O Instagram não devolveu o token.");
  const long = await igFetch<{ access_token: string; expires_in: number }>(
    `${IG_GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: appSecret, access_token: shortToken })}`,
  );
  return long;
}

export async function refreshToken(token: string, budget?: Budget) {
  return igFetch<{ access_token: string; expires_in: number }>(
    `${IG_GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`,
    budget,
  );
}

export type IgProfile = {
  user_id: string;
  username?: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
};
export async function getProfile(token: string, budget?: Budget) {
  const p = await igFetch<IgProfile & { id?: string }>(
    `${IG_GRAPH}/${IG_VERSION}/me?${new URLSearchParams({
      fields: "user_id,username,name,account_type,profile_picture_url,followers_count,media_count",
      access_token: token,
    })}`,
    budget,
  );
  return { ...p, user_id: String(p.user_id ?? p.id ?? "") };
}

export type IgMedia = {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  thumbnail_url?: string;
  media_url?: string;
  timestamp: string;
};
const MEDIA_FIELDS = "id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp";

/** Posts do feed/reels publicados desde `since`, mais recentes primeiro. */
export async function listMedia(token: string, since: Date, budget: Budget, maxPages = 4) {
  const out: IgMedia[] = [];
  let url: string | undefined = `${IG_GRAPH}/${IG_VERSION}/me/media?${new URLSearchParams({ fields: MEDIA_FIELDS, limit: "50", access_token: token })}`;
  for (let page = 0; url && page < maxPages; page++) {
    const r: { data: IgMedia[]; paging?: { next?: string } } = await igFetch(url, budget);
    let older = false;
    for (const m of r.data ?? []) {
      if (new Date(m.timestamp) < since) {
        older = true;
        break;
      }
      out.push(m);
    }
    url = older ? undefined : r.paging?.next;
  }
  return out;
}

export async function listStories(token: string, budget: Budget) {
  const r = await igFetch<{ data: IgMedia[] }>(
    `${IG_GRAPH}/${IG_VERSION}/me/stories?${new URLSearchParams({ fields: MEDIA_FIELDS, access_token: token })}`,
    budget,
  );
  return (r.data ?? []).map((m) => ({ ...m, media_product_type: "STORY" }));
}

const METRICS_BY_TYPE: Record<string, string[]> = {
  FEED: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "follows", "profile_visits"],
  REELS: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions"],
  STORY: ["views", "reach", "shares", "total_interactions", "follows", "profile_visits", "replies"],
};
const CORE: Record<string, string[]> = {
  FEED: ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions"],
  REELS: ["views", "reach", "likes", "comments", "saved", "shares"],
  STORY: ["views", "reach", "shares", "total_interactions"],
};

type InsightRow = { name: string; values?: { value: number }[]; total_value?: { value: number } };
const toMap = (rows: InsightRow[]) =>
  Object.fromEntries(rows.map((r) => [r.name, r.total_value?.value ?? r.values?.[0]?.value ?? null]).filter(([, v]) => v != null));

/** Métricas de um post. Se a Meta recusar alguma métrica opcional, tenta só as principais. */
export async function mediaInsights(token: string, m: IgMedia, budget: Budget) {
  const type = m.media_product_type === "REELS" ? "REELS" : m.media_product_type === "STORY" ? "STORY" : "FEED";
  const ask = async (metrics: string[]) =>
    igFetch<{ data: InsightRow[] }>(
      `${IG_GRAPH}/${IG_VERSION}/${m.id}/insights?${new URLSearchParams({ metric: metrics.join(","), access_token: token })}`,
      budget,
    );
  try {
    return toMap((await ask(METRICS_BY_TYPE[type])).data ?? []);
  } catch (e) {
    if (e instanceof IgError && (e.fatal || e.code === -1)) throw e;
    if (budget.left < 2) throw e;
    return toMap((await ask(CORE[type])).data ?? []);
  }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Métricas da conta por dia (alcance e views). "profile_views" não existe mais na API com login do Instagram.
 * Alcance vem em série diária; views só como total, então pedimos 1 dia por chamada.
 */
export async function accountDaily(token: string, igUserId: string, from: Date, to: Date, budget: Budget, maxViewDays: number) {
  const days = new Map<string, { day: string; reach?: number; views?: number }>();
  const since = Math.floor(from.getTime() / 1000);
  const until = Math.floor(to.getTime() / 1000);
  try {
    const r = await igFetch<{ data: { name: string; values?: { value: number; end_time: string }[] }[] }>(
      `${IG_GRAPH}/${IG_VERSION}/${igUserId}/insights?${new URLSearchParams({
        metric: "reach",
        period: "day",
        metric_type: "time_series",
        since: String(since),
        until: String(until),
        access_token: token,
      })}`,
      budget,
    );
    for (const v of r.data?.[0]?.values ?? []) {
      // end_time marca o fim do dia (horário do Pacífico); o dia medido é o anterior.
      const d = new Date(new Date(v.end_time).getTime() - 12 * 3600 * 1000);
      const key = ymd(d);
      days.set(key, { ...(days.get(key) ?? { day: key }), reach: v.value });
    }
  } catch (e) {
    if (e instanceof IgError && (e.fatal || e.code === -1)) throw e;
  }
  const cursor = new Date(to);
  for (let i = 0; i < maxViewDays && cursor > from && budget.left > 3; i++) {
    const end = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate()));
    const start = new Date(end.getTime() - 86400 * 1000);
    try {
      const r = await igFetch<{ data: InsightRow[] }>(
        `${IG_GRAPH}/${IG_VERSION}/${igUserId}/insights?${new URLSearchParams({
          metric: "views",
          period: "day",
          metric_type: "total_value",
          since: String(Math.floor(start.getTime() / 1000)),
          until: String(Math.floor(end.getTime() / 1000)),
          access_token: token,
        })}`,
        budget,
      );
      const key = ymd(start);
      const views = toMap(r.data ?? []).views as number | undefined;
      if (views != null) days.set(key, { ...(days.get(key) ?? { day: key }), views });
    } catch (e) {
      if (e instanceof IgError && (e.fatal || e.code === -1)) throw e;
      break;
    }
    cursor.setTime(start.getTime());
  }
  return [...days.values()];
}
