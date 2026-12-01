/**
 * Mensagens de envio para aprovação (Lote 8): e-mail e WhatsApp.
 */

export const DEFAULT_APPROVAL_MESSAGE =
  "Oi, {nome}! Os conteúdos de {mes} estão prontos para sua aprovação 💜✨\n" +
  "São {quantidade} posts. Você consegue ver, aprovar ou pedir ajuste aqui: {link}\n" +
  "Pode me dar um retorno até {prazo}?\n" +
  "Obrigada!";

export const DEFAULT_REMINDER_MESSAGE =
  "Oi, {nome}! Passando para lembrar dos conteúdos de {mes} 💜✨\n" +
  "Ainda faltam {quantidade} posts para sua aprovação. É só abrir aqui: {link}\n" +
  "Consegue me dar um retorno até {prazo}?\n" +
  "Obrigada!";

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "2026-12-01" → "dezembro". Com ano se não for o ano atual. */
export function monthName(month: string, now = new Date()) {
  const [y, m] = month.split("-").map(Number);
  const name = MONTHS[(m || 1) - 1];
  return y && y !== now.getFullYear() ? `${name} de ${y}` : name;
}

/** Primeiro dia do mês, em AAAA-MM-01. */
export function monthStart(date: string | Date = new Date()) {
  const d = typeof date === "string" ? new Date(date + "T12:00:00") : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

/** Hoje + N dias úteis (sem sábado e domingo). */
export function addBusinessDays(from: Date, days: number) {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) added++;
  }
  return d;
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "quarta, 02/12" */
export function deadlineLabel(d: Date) {
  return `${WEEKDAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Primeiro nome para a saudação ("Dra. Amélia Rosa" → "Dra. Amélia"). */
export function greetingName(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "tudo bem";
  if (/^(dr|dra|sr|sra)\.?$/i.test(parts[0]) && parts[1]) return `${parts[0]} ${parts[1]}`;
  return parts[0];
}

export function fillMessage(
  template: string | null | undefined,
  vars: { nome: string; mes: string; quantidade: number; link: string; prazo: string },
) {
  return (template?.trim() || DEFAULT_APPROVAL_MESSAGE)
    .replaceAll("{nome}", vars.nome)
    .replaceAll("{mes}", vars.mes)
    .replaceAll("{quantidade}", String(vars.quantidade))
    .replaceAll("{link}", vars.link)
    .replaceAll("{prazo}", vars.prazo)
    // Singular quando for 1: "São 1 posts" → "É 1 post", "faltam 1 posts" → "falta 1 post".
    .replace(/São 1 posts/g, "É 1 post")
    .replace(/faltam 1 posts/g, "falta 1 post")
    .replace(/\b1 posts\b/g, "1 post");
}

/** Número para o wa.me: só dígitos, com 55 quando faltar o país. */
export function whatsappNumber(raw: string | null | undefined) {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function whatsappUrl(phone: string | null | undefined, text: string) {
  const n = whatsappNumber(phone);
  const base = n ? `https://wa.me/${n}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function reviewUrl(token: string, origin = typeof window !== "undefined" ? window.location.origin : "https://app.rsmmarketing.com.br") {
  return `${origin}/review/${token}`;
}

export const CHANNEL_LABEL: Record<string, string> = {
  portal: "Portal",
  link: "Link",
  equipe: "Equipe (recebido por fora)",
};
