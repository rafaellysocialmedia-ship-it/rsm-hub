/**
 * Modelos de mensagem do WhatsApp do RSM (aprovados pela Rafa em 25/12/2026).
 * O texto aqui é o mesmo cadastrado na Meta; o RSM só manda os valores de cada {{n}}, na ordem.
 */
export type WaTemplateName =
  | "rsm_cobranca_antes"
  | "rsm_cobranca_dia"
  | "rsm_cobranca_depois"
  | "rsm_posts_aprovacao"
  | "rsm_relatorio_pronto"
  | "rsm_reuniao_convite"
  | "rsm_reuniao_lembrete";

export const WA_LANGUAGE = "pt_BR";

export const WA_TEMPLATES: Record<WaTemplateName, { label: string; body: string; params: string[]; example: string[] }> = {
  rsm_cobranca_antes: {
    label: "Cobrança: 3 dias antes",
    body: "Oi, {{1}}! Passando para lembrar que a mensalidade de {{2}} ({{3}}) vence dia {{4}} 💜✨ Pague por aqui: {{5}}. Após o vencimento, há multa de 2% e juros de 1% ao mês. Obrigada!",
    params: ["nome", "mês", "valor", "vencimento", "link"],
    example: ["Ana", "janeiro", "R$ 1.200,00", "10/01", "https://app.rsmmarketing.com.br/pagar/exemplo"],
  },
  rsm_cobranca_dia: {
    label: "Cobrança: no dia",
    body: "Oi, {{1}}! Hoje é o vencimento da mensalidade de {{2}} ({{3}}). Segue o link para pagamento: {{4}} 💜✨ A partir de amanhã, há multa de 2% e juros de 1% ao mês. Obrigada!",
    params: ["nome", "mês", "valor", "link"],
    example: ["Ana", "janeiro", "R$ 1.200,00", "https://app.rsmmarketing.com.br/pagar/exemplo"],
  },
  rsm_cobranca_depois: {
    label: "Cobrança: 2 dias depois",
    body: "Oi, {{1}}! Não identifiquei o pagamento da mensalidade de {{2}} ainda. Consegue verificar até amanhã? Link: {{3}}. O valor já conta com multa de 2% e juros de 1% ao mês. Se já pagou, me manda o comprovante que eu dou baixa 💜✨ Obrigada!",
    params: ["nome", "mês", "link"],
    example: ["Ana", "janeiro", "https://app.rsmmarketing.com.br/pagar/exemplo"],
  },
  rsm_posts_aprovacao: {
    label: "Posts para aprovação",
    body: "Oi, {{1}}! Os posts de {{2}} estão prontos para a sua aprovação 💜✨ É só abrir aqui: {{3}}. Consegue olhar até {{4}}? Obrigada!",
    params: ["nome", "mês", "link", "prazo"],
    example: ["Ana", "janeiro", "https://app.rsmmarketing.com.br/aprovar/exemplo", "amanhã"],
  },
  rsm_relatorio_pronto: {
    label: "Relatório pronto",
    body: "Oi, {{1}}! O relatório de {{2}} do seu perfil já está disponível 💜✨ Confira aqui: {{3}}. Qualquer dúvida, é só me chamar. Obrigada!",
    params: ["nome", "mês", "link"],
    example: ["Ana", "dezembro", "https://app.rsmmarketing.com.br/relatorio/exemplo"],
  },
  rsm_reuniao_convite: {
    label: "Reunião: convite para agendar",
    body: "Oi, {{1}}! Está chegando a hora da nossa reunião de acompanhamento do seu perfil 💜✨ Escolha o melhor horário para você por aqui: {{2}}. Consegue marcar até {{3}}? Obrigada!",
    params: ["nome", "link de agendamento", "prazo"],
    example: ["Ana", "https://calendar.app.google/fxtS5bwHeVpLXyrh7", "sexta-feira"],
  },
  rsm_reuniao_lembrete: {
    label: "Reunião: lembrete do dia anterior",
    body: "Oi, {{1}}! Passando para lembrar da nossa reunião de acompanhamento amanhã, {{2}}, às {{3}} 💜✨ Link para entrar: {{4}}. Até lá! Obrigada!",
    params: ["nome", "data", "hora", "link da reunião"],
    example: ["Ana", "15/01", "10h", "https://meet.google.com/exemplo"],
  },
};

/** Link de agendamento padrão (Google Agenda da Rafa); dá para trocar em Configurações › Financeiro › WhatsApp. */
export const DEFAULT_BOOKING_URL = "https://calendar.app.google/fxtS5bwHeVpLXyrh7";

export const BILLING_TEMPLATE = {
  before: "rsm_cobranca_antes",
  due: "rsm_cobranca_dia",
  after: "rsm_cobranca_depois",
} as const;

/**
 * Número brasileiro no formato que o WhatsApp usa (só dígitos, com 55).
 * Aceita "(88) 9 9999-9999", "88999999999", "+55 88 ...". Devolve null se não parecer um celular.
 */
export function waNumber(raw: string | null | undefined): string | null {
  let d = (raw ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (!d.startsWith("55")) return d.length >= 10 && d.length <= 15 ? d : null;
  return d.length === 12 || d.length === 13 ? d : null;
}

/** Quantas variáveis {{n}} o texto tem. */
export const waParamCount = (body: string) => new Set(body.match(/\{\{\d+\}\}/g) ?? []).size;
