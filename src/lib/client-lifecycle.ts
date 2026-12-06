/** Lote 15 · Ciclo de vida do cliente: situação, onboarding, saída e mensagens. */
import { greetingName } from "@/lib/approval-message";
import type { ClientAlert } from "@/lib/client-alerts";

export type Situation = "onboarding" | "active" | "frozen" | "leaving" | "closed";
export type AlertLevel = "urgent" | "warning";

/** Lote 15c: as situações passam a ser só estas 5. "Precisa de ação" e "Atenção" viram um sinal à parte. */
export const SITUATION_META: Record<Situation, { label: string; tone: string; order: number }> = {
  onboarding: { label: "Em onboarding", tone: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300", order: 2 },
  active: { label: "Ativo", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", order: 3 },
  frozen: { label: "Congelado", tone: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300", order: 1 },
  leaving: { label: "Em saída", tone: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300", order: 1 },
  closed: { label: "Encerrado", tone: "border-border bg-muted text-muted-foreground", order: 5 },
};

export const ALERT_META: Record<AlertLevel, { label: string; tone: string }> = {
  urgent: { label: "Precisa de ação", tone: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300" },
  warning: { label: "Atenção", tone: "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300" },
};

export type ClientFreeze = {
  id: string;
  client_id: string;
  reason: string;
  reason_text: string;
  review_date: string;
  deliveries: "pause" | "continue";
  status: "open" | "reactivated" | "renegotiated" | "closed";
  started_on: string;
  ended_on: string | null;
  outcome_note: string;
};

export const FREEZE_REASONS: Record<string, string> = {
  price_negotiation: "Negociação de valor",
  late_payment: "Pagamento em atraso",
  client_pause: "Pausa pedida pelo cliente",
  other: "Outro",
};

export type ClientExit = {
  id: string;
  client_id: string;
  requested_on: string;
  end_date: string;
  reason: string;
  reason_text: string;
  try_revert: boolean;
  status: "in_progress" | "closed" | "reverted";
  checklist: Record<string, boolean>;
  farewell_sent_at: string | null;
  closed_at: string | null;
};

export const EXIT_REASONS: Record<string, string> = {
  price: "Preço",
  results: "Resultado",
  internal_change: "Mudança interna",
  service: "Atendimento",
  other: "Outro",
};

export const EXIT_CHECKLIST: { key: string; label: string }[] = [
  { key: "last_posts", label: "Últimas publicações combinadas" },
  { key: "last_report", label: "Último relatório enviado" },
  { key: "final_charges", label: "Cobranças finais conferidas" },
  { key: "access_revoked", label: "Acessos devolvidos/revogados (e Instagram desconectado do RSM)" },
  { key: "portal_off", label: "Portal desativado na data final" },
  { key: "farewell", label: "Mensagem de despedida enviada" },
];

export const ONBOARDING_ITEMS: { key: string; label: string; hint: string }[] = [
  { key: "contract", label: "Contrato assinado", hint: "Marque quando o contrato voltar assinado." },
  { key: "first_charge", label: "Primeira cobrança criada", hint: "Marca sozinho quando existir uma cobrança." },
  { key: "briefing", label: "Briefing preenchido", hint: "Marca sozinho quando objetivo e público estiverem na Estratégia." },
  { key: "identity", label: "Identidade visual cadastrada", hint: "Marca sozinho com logo e cores na Estratégia." },
  { key: "access", label: "Acessos recebidos", hint: "Marca sozinho quando houver um acesso cadastrado." },
  { key: "instagram", label: "Instagram conectado", hint: "Marca sozinho quando o Instagram for conectado." },
  { key: "approver", label: "Aprovador cadastrado e link do portal testado", hint: "Precisa de um aprovador nos Contatos; marque depois de testar o link." },
  { key: "welcome", label: "Mensagem de boas-vindas enviada", hint: "Marca sozinho ao enviar pelo e-mail ou WhatsApp." },
];

const todayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });

export function daysUntil(iso: string) {
  const a = Date.UTC(+todayISO().slice(0, 4), +todayISO().slice(5, 7) - 1, +todayISO().slice(8, 10));
  const b = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export const dateBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

export type ClientSituationInfo = {
  situation: Situation;
  reason: string;
  /** Sinal à parte das situações: alertas urgentes ("Precisa de ação") ou de atenção. */
  alert: AlertLevel | null;
  alertReason: string;
  /** Ordem padrão da lista: quem precisa de ação primeiro. */
  rank: number;
};

/** Situação do cliente (5 possíveis) e o motivo (aparece ao passar o mouse). */
export function clientSituation(
  client: { churned?: boolean | null; status?: string | null; onboarding_open?: boolean | null },
  alerts: ClientAlert[],
  exit?: ClientExit | null,
  freeze?: ClientFreeze | null,
): ClientSituationInfo {
  const urgent = alerts.filter((a) => a.level === "urgent");
  const warn = alerts.filter((a) => a.level === "warning");
  const alert: AlertLevel | null = urgent.length ? "urgent" : warn.length ? "warning" : null;
  const alertReason = (urgent.length ? urgent : warn).map((a) => a.label).join(" · ");
  const base = { alert, alertReason };
  if (client.churned || client.status === "inactive")
    return { situation: "closed", reason: "Contrato encerrado", alert: null, alertReason: "", rank: 9 };
  if (exit && exit.status === "in_progress") {
    const d = daysUntil(exit.end_date);
    return {
      ...base,
      situation: "leaving",
      reason: d >= 0 ? `Sai em ${d} dia${d === 1 ? "" : "s"} (${dateBR(exit.end_date)}) · ${EXIT_REASONS[exit.reason] ?? ""}` : "Data final passou: encerra hoje à noite",
      rank: alert === "urgent" ? 0 : 2,
    };
  }
  if (freeze && freeze.status === "open") {
    const d = daysUntil(freeze.review_date);
    const when = d < 0 ? `revisão atrasada (${dateBR(freeze.review_date)})` : d === 0 ? "revisão hoje" : `revisão em ${dateBR(freeze.review_date)}`;
    return {
      ...base,
      situation: "frozen",
      reason: `${FREEZE_REASONS[freeze.reason] ?? "Congelado"}${freeze.reason_text ? ` (${freeze.reason_text})` : ""} · ${when} · entregas ${freeze.deliveries === "pause" ? "pausadas" : "continuando"}`,
      rank: d <= 0 ? 0 : 1,
    };
  }
  // Cliente novo fica "Em onboarding" até fechar o checklist.
  if (client.onboarding_open)
    return { ...base, situation: "onboarding", reason: "Checklist de onboarding em andamento", rank: alert === "urgent" ? 0 : 3 };
  return {
    ...base,
    situation: "active",
    reason: alert ? alertReason : "Nada pendente",
    rank: alert === "urgent" ? 0 : alert === "warning" ? 4 : 5,
  };
}

export const DEFAULT_WELCOME = `Oi, {nome}! Que alegria ter você por aqui 💜✨
Para começarmos, preciso de 3 coisas até sexta-feira: o briefing ({link}), seus acessos e sua logo/cores.
Os conteúdos do mês vão chegar sempre por um link, onde você aprova ou pede ajuste com um toque.
Qualquer dúvida, é só me chamar aqui!
Obrigada`;

export const DEFAULT_FAREWELL = `Oi, {nome}! Foi muito bom cuidar do seu Instagram 💜✨
Até {data_final} sigo com as publicações combinadas, e te envio o relatório final até lá.
Se um dia quiser retomar, é só me chamar.
Obrigada pela confiança!`;

export function fillLifecycleMessage(template: string, vars: { nome?: string | null; link?: string; dataFinal?: string }) {
  return template
    .replaceAll("{nome}", greetingName(vars.nome))
    .replaceAll("{link}", vars.link ?? "")
    .replaceAll("{data_final}", vars.dataFinal ? dateBR(vars.dataFinal) : "");
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}

export { todayISO as todayFortalezaISO };
