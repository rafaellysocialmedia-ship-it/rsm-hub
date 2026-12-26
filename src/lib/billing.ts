import { currentClientOrigin } from "@/lib/brand";
/**
 * Cobrança recorrente (Lote 13): textos dos lembretes, etapas da cobrança e link de pagamento.
 * Vale no navegador e no servidor (e-mails automáticos).
 */
import { greetingName, monthName } from "@/lib/approval-message";

export type BillingStage = "review" | "released" | "to_check";
export type ReminderKind = "before" | "due" | "after";

export const DEFAULT_REMINDERS: Record<ReminderKind, string> = {
  before:
    "Oi, {nome}! Passando para lembrar que a mensalidade de {mes} ({valor}) vence dia {data} 💜✨ Pix aqui: {link}. Após o vencimento, há multa de 2% e juros de 1% ao mês. Obrigada!",
  due: "Oi, {nome}! Hoje é o vencimento da mensalidade de {mes} ({valor}). Segue o link para pagamento: {link} 💜✨ A partir de amanhã, há multa de 2% e juros de 1% ao mês. Obrigada!",
  after:
    "Oi, {nome}! Não identifiquei o pagamento da mensalidade de {mes} ainda. Consegue verificar até amanhã? Link: {link}. O valor já conta com multa de 2% e juros de 1% ao mês, calculados automaticamente. Se já pagou, me manda o comprovante que eu dou baixa 💜✨ Obrigada!",
};

export const REMINDER_LABEL: Record<string, string> = {
  before: "3 dias antes",
  due: "No vencimento",
  after: "2 dias depois",
  overdue_alert: "Alerta de 7 dias (equipe)",
  manual: "Cobrança avulsa",
};

export const REMINDER_CHANNEL_LABEL: Record<string, string> = {
  email: "E-mail automático",
  whatsapp: "WhatsApp",
  alert: "Aviso no Início",
};

export const STAGE_LABEL: Record<BillingStage, string> = {
  review: "Aguardando revisão",
  released: "Liberada",
  to_check: "Conferir",
};

export const brl = (v: number | string | null | undefined) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function payUrl(
  token: string,
  origin = currentClientOrigin(),
) {
  return `${origin}/pagar/${token}`;
}

/** Dias entre duas datas AAAA-MM-DD (b − a). */
function diffDays(a: string, b: string) {
  const ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((tb - ta) / 86_400_000);
}

/** Qual texto usar hoje: antes do vencimento, no dia ou depois. */
export function reminderKindFor(dueDate: string, today: string): ReminderKind {
  const d = diffDays(today, dueDate);
  if (d > 0) return "before";
  if (d === 0) return "due";
  return "after";
}

export function fillBillingMessage(
  template: string | null | undefined,
  kind: ReminderKind,
  vars: { nome: string | null | undefined; competence?: string | null; dueDate: string; amount: number; link: string },
) {
  const month = monthName((vars.competence ?? vars.dueDate).slice(0, 7) + "-01");
  return (template?.trim() || DEFAULT_REMINDERS[kind])
    .replaceAll("{nome}", greetingName(vars.nome))
    .replaceAll("{mes}", month)
    .replaceAll("{valor}", brl(vars.amount))
    .replaceAll("{data}", ddmm(vars.dueDate))
    .replaceAll("{link}", vars.link);
}

export const REMINDER_SUBJECT: Record<ReminderKind, (mes: string) => string> = {
  before: (mes) => `Lembrete: mensalidade de ${mes} vence em 3 dias 💜✨`,
  due: (mes) => `Hoje é o vencimento da mensalidade de ${mes} 💜✨`,
  after: (mes) => `Mensalidade de ${mes}: ainda não identifiquei o pagamento`,
};
