/** Lote 15 · Ciclo de vida do cliente: situação, onboarding, saída e mensagens. */
import { greetingName } from "@/lib/approval-message";
import type { ClientAlert } from "@/lib/client-alerts";

export type Situation = "needs_action" | "attention" | "ok" | "onboarding" | "leaving" | "closed";

export const SITUATION_META: Record<Situation, { label: string; tone: string; order: number }> = {
  needs_action: { label: "Precisa de ação", tone: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300", order: 0 },
  leaving: { label: "Em saída", tone: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300", order: 1 },
  attention: { label: "Atenção", tone: "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300", order: 2 },
  onboarding: { label: "Em onboarding", tone: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300", order: 3 },
  ok: { label: "Em dia", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", order: 4 },
  closed: { label: "Encerrado", tone: "border-border bg-muted text-muted-foreground", order: 5 },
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

/** Situação do cliente e o motivo (aparece ao passar o mouse). */
export function clientSituation(
  client: { churned?: boolean | null; status?: string | null; onboarding_open?: boolean | null },
  alerts: ClientAlert[],
  exit?: ClientExit | null,
): { situation: Situation; reason: string } {
  if (client.churned || client.status === "inactive") return { situation: "closed", reason: "Contrato encerrado" };
  if (exit && exit.status === "in_progress") {
    const d = daysUntil(exit.end_date);
    return {
      situation: "leaving",
      reason: d >= 0 ? `Sai em ${d} dia${d === 1 ? "" : "s"} (${dateBR(exit.end_date)}) · ${EXIT_REASONS[exit.reason] ?? ""}` : "Data final passou: encerra hoje à noite",
    };
  }
  const urgent = alerts.filter((a) => a.level === "urgent");
  // Cliente novo fica "Em onboarding" até fechar o checklist; alertas urgentes entram no motivo.
  if (client.onboarding_open)
    return {
      situation: "onboarding",
      reason: ["Checklist de onboarding em andamento", ...urgent.map((a) => a.label)].join(" · "),
    };
  if (urgent.length) return { situation: "needs_action", reason: urgent.map((a) => a.label).join(" · ") };
  const warn = alerts.filter((a) => a.level === "warning");
  if (warn.length) return { situation: "attention", reason: warn.map((a) => a.label).join(" · ") };
  return { situation: "ok", reason: "Nada pendente" };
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
