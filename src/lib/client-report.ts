/**
 * Relatório mensal automático (Lote 12): tipos, rótulos e a mensagem de envio.
 */

export type ReportTotals = {
  posts: number;
  reach: number;
  views: number;
  engagement: number;
  followers_gained: number | null;
  followers_method: "daily" | "posts" | "manual";
};

export type ReportTopPost = {
  media_id: string;
  kind: string;
  caption: string;
  permalink: string | null;
  posted_at: string;
  reach: number;
  views: number;
  engagement: number;
  post_id: string | null;
};

export type ReportData = {
  version: number;
  month: string;
  previous_month: string;
  client: { name: string; logo: string | null };
  instagram: { connected: boolean; username: string | null; connected_at: string | null; last_sync_at: string | null };
  source: "instagram" | "manual" | "none";
  summary: ReportTotals | null;
  previous: ReportTotals | null;
  deliveries: {
    posts_done: number;
    posts_contracted: number;
    videos_done: number;
    videos_contracted: number;
    total_contracted: number;
    used: number;
    balance: number;
    balance_source: "ledger" | "estimate";
  };
  top: ReportTopPost[];
  followers_series: { day: string; followers: number }[];
  formats: { kind: string; posts: number; avg_reach: number }[];
  best_format: { kind: string; posts: number; avg_reach: number } | null;
  traffic: { campaigns: number; spend: number; leads: number; cpl: number | null } | null;
  generated_at: string;
};

export type ReportStatus = "draft" | "reviewed" | "sent";

export type ClientReport = {
  id: string;
  client_id: string;
  report_month: string;
  status: ReportStatus;
  data: ReportData;
  comment: string;
  next_step: string;
  hidden_sections: string[];
  generated_at: string;
  reviewed_at: string | null;
  sent_at: string | null;
  sent_channels: string[];
  first_opened_at: string | null;
  last_opened_at: string | null;
  open_count: number;
  updated_at: string;
};

export const REPORT_STATUS: Record<ReportStatus, { label: string; className: string }> = {
  draft: { label: "Rascunho", className: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" },
  reviewed: { label: "Revisado", className: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-500/10 dark:text-sky-300" },
  sent: { label: "Enviado", className: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" },
};

/** Seções que podem ser escondidas antes do envio (na ordem do relatório). */
export const REPORT_SECTIONS: { key: string; label: string }[] = [
  { key: "summary", label: "Resumo em 4 números" },
  { key: "deliveries", label: "Entregas do plano" },
  { key: "top", label: "Top 3 publicações" },
  { key: "followers", label: "Evolução de seguidores" },
  { key: "format", label: "Melhor formato" },
  { key: "traffic", label: "Tráfego pago" },
  { key: "comment", label: "Comentário da sua social media" },
  { key: "highlight", label: "Destaque do mês e próximo passo" },
];

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "2026-11-01" → "novembro de 2026" (ou só "novembro"). */
export function reportMonthLabel(month: string, withYear = true) {
  const [y, m] = month.slice(0, 10).split("-").map(Number);
  const name = MONTHS[(m || 1) - 1];
  return withYear ? `${name} de ${y}` : name;
}

/** "Novembro de 2026" (só a primeira letra maiúscula). */
export function reportMonthTitle(month: string, withYear = true) {
  const t = reportMonthLabel(month, withYear);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Mês anterior ao atual (fuso do navegador), em AAAA-MM-01. */
export function previousMonthStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** Variação percentual; null quando não dá para comparar. */
export function pctChange(cur: number | null | undefined, prev: number | null | undefined) {
  if (cur == null || prev == null || prev === 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

export const fmtInt = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("pt-BR"));
export const fmtBRL = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Primeiras palavras da legenda, sem emojis soltos no fim. */
export function captionTitle(caption: string, words = 7) {
  const parts = caption.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const t = parts.slice(0, words).join(" ");
  return parts.length > words ? `${t}…` : t;
}

/** Destaque em 1 linha para a mensagem de envio. */
export function highlightLine(d: ReportData) {
  const bits: string[] = [];
  const reach = pctChange(d.summary?.reach, d.previous?.reach);
  if (reach != null && reach > 0) bits.push(`Seu alcance cresceu ${reach}%`);
  else if (d.summary?.reach) bits.push(`Seus posts alcançaram ${fmtInt(d.summary.reach)} contas`);
  const top = d.top[0];
  if (top) bits.push(`${bits.length ? "e o" : "O"} ${top.kind.toLowerCase()} "${captionTitle(top.caption, 6)}" foi o post com mais engajamento`);
  if (!bits.length) {
    const del = d.deliveries;
    return `Entregamos ${del.posts_done + del.videos_done} conteúdos no mês.`;
  }
  return bits.join(" ") + ".";
}

export const DEFAULT_REPORT_MESSAGE =
  "Oi, {nome}! O relatório de {mes} do seu Instagram está pronto 💜✨\n" +
  "{destaque}\n" +
  "Veja completo aqui: {link}\n" +
  "Se quiser conversar sobre os resultados, podemos marcar uma call até sexta.\n" +
  "Obrigada!";

export function fillReportMessage(
  template: string | null | undefined,
  vars: { nome: string; mes: string; destaque: string; link: string },
) {
  return (template?.trim() || DEFAULT_REPORT_MESSAGE)
    .replaceAll("{nome}", vars.nome)
    .replaceAll("{mes}", vars.mes)
    .replaceAll("{destaque}", vars.destaque)
    .replaceAll("{link}", vars.link);
}

export function reportUrl(token: string, origin = typeof window !== "undefined" ? window.location.origin : "https://app.rsmmarketing.com.br") {
  return `${origin}/relatorio/${token}`;
}
