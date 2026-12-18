/**
 * Meta Ads (Marketing API) — só leitura, só no servidor (Lote 18).
 * Login da agência pelo Facebook (permissão ads_read). O token longo (60 dias) é cifrado
 * com a mesma chave do Instagram antes de ir ao banco.
 */
export const FB_GRAPH = "https://graph.facebook.com";
export const FB_VERSION = "v25.0";
export const META_ADS_SCOPES = ["ads_read"];

export function metaEnv() {
  return {
    appId: process.env.META_APP_ID ?? "",
    appSecret: process.env.META_APP_SECRET ?? "",
  };
}
export function metaConfigured() {
  const e = metaEnv();
  return !!(e.appId && e.appSecret && process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY);
}

export const metaRedirectUri = (origin: string) => `${origin}/api/integrations/meta-ads/callback`;

export function metaAuthorizeUrl(origin: string, state: string) {
  const p = new URLSearchParams({
    client_id: metaEnv().appId,
    redirect_uri: metaRedirectUri(origin),
    response_type: "code",
    scope: META_ADS_SCOPES.join(","),
    state,
  });
  return `https://www.facebook.com/${FB_VERSION}/dialog/oauth?${p.toString()}`;
}

export class MetaError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
  }
}

async function fb<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = path.startsWith("http") ? path : `${FB_GRAPH}/${FB_VERSION}/${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url);
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || data.error) throw new MetaError(data.error?.message ?? `Meta respondeu ${res.status}`, data.error?.code);
  return data;
}

/** Código do login → token longo (cerca de 60 dias). */
export async function metaExchangeCode(origin: string, code: string) {
  const { appId, appSecret } = metaEnv();
  const short = await fb<{ access_token: string }>("oauth/access_token", {
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: metaRedirectUri(origin),
    code,
  });
  const long = await fb<{ access_token: string; expires_in?: number }>("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: short.access_token,
  });
  return { access_token: long.access_token, expires_in: long.expires_in ?? 60 * 86400 };
}

export async function metaMe(token: string) {
  return fb<{ id: string; name?: string }>("me", { fields: "id,name", access_token: token });
}

export type AdAccount = { id: string; name: string; currency: string; account_status: number };

/** Contas de anúncios que o login enxerga (inclusive as compartilhadas pelo cliente com a agência). */
export async function listAdAccounts(token: string) {
  const out: AdAccount[] = [];
  let next: string | undefined = `${FB_GRAPH}/${FB_VERSION}/me/adaccounts?${new URLSearchParams({
    fields: "id,name,currency,account_status",
    limit: "200",
    access_token: token,
  })}`;
  for (let i = 0; next && i < 5; i++) {
    const page: { data: AdAccount[]; paging?: { next?: string } } = await fb(next, {});
    out.push(...page.data);
    next = page.paging?.next;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_web_lead"];

type InsightRow = {
  campaign_id: string;
  campaign_name: string;
  date_start: string;
  spend?: string;
  reach?: string;
  impressions?: string;
  clicks?: string;
  actions?: { action_type: string; value: string }[];
};

/** Leads da linha: o tipo "lead" já soma os demais; sem ele, o primeiro que existir. */
export function leadsOf(actions: InsightRow["actions"]) {
  if (!actions?.length) return 0;
  for (const t of LEAD_TYPES) {
    const a = actions.find((x) => x.action_type === t);
    if (a) return Math.round(Number(a.value) || 0);
  }
  return 0;
}

/** Números por campanha e por dia de uma conta, do dia `since` até ontem. */
export async function accountInsights(token: string, adAccountId: string, since: string, until: string) {
  const rows: InsightRow[] = [];
  let next: string | undefined = `${FB_GRAPH}/${FB_VERSION}/${adAccountId}/insights?${new URLSearchParams({
    level: "campaign",
    fields: "campaign_id,campaign_name,spend,reach,impressions,clicks,actions",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    limit: "500",
    access_token: token,
  })}`;
  for (let i = 0; next && i < 8; i++) {
    const page: { data: InsightRow[]; paging?: { next?: string } } = await fb(next, {});
    rows.push(...page.data);
    next = page.paging?.next;
  }
  return rows;
}

export async function campaignStatuses(token: string, adAccountId: string) {
  const page = await fb<{ data: { id: string; effective_status: string }[] }>(`${adAccountId}/campaigns`, {
    fields: "id,effective_status",
    limit: "500",
    access_token: token,
  });
  return new Map(page.data.map((c) => [c.id, c.effective_status]));
}

export function toDailyRows(adAccountId: string, rows: InsightRow[], status: Map<string, string>) {
  return rows.map((r) => ({
    ad_account_id: adAccountId,
    campaign_id: r.campaign_id,
    campaign_name: r.campaign_name,
    campaign_status: status.get(r.campaign_id) ?? null,
    date: r.date_start,
    spend: Number(r.spend ?? 0),
    reach: Number(r.reach ?? 0),
    impressions: Number(r.impressions ?? 0),
    clicks: Number(r.clicks ?? 0),
    leads: leadsOf(r.actions),
  }));
}
