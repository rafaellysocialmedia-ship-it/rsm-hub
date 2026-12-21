import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createAiGatewayProvider } from "@/lib/ai-gateway.server";
import { STRATEGY_FIELDS } from "@/lib/account-workspace";
import { isLawyerSegment, OAB_RULES } from "@/lib/oab";

type Sb = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export type CaptionOption = { caption: string; cta: string; hashtags: string };
export type CaptionMode = "new" | "shorter" | "formal" | "lighter";

export type CaptionInput = {
  clientId: string;
  theme: string;
  briefing?: string;
  headline?: string;
  format?: string;
  mode: CaptionMode;
  base?: CaptionOption;
};

function aiModel() {
  const key = process.env.AI_API_KEY;
  if (!key) throw new Error("A IA ainda não está configurada (falta a chave AI_API_KEY no servidor).");
  const baseURL = process.env.AI_BASE_URL || "https://api.openai.com/v1";
  const model = process.env.AI_MODEL || "gpt-4.1-mini";
  return { model, provider: createAiGatewayProvider(key, baseURL) };
}

async function check(sb: Sb, kind: string, clientId: string | null) {
  const { data, error } = await sb.rpc("ai_check", { _kind: kind, _client_id: clientId });
  if (error) throw new Error(error.message);
  const r = data as { ok: boolean; reason?: string } | null;
  if (!r?.ok) throw new Error(r?.reason || "Sem permissão para usar a IA.");
}

async function record(sb: Sb, kind: string, clientId: string | null, model: string, usage: { inputTokens?: number; outputTokens?: number } | undefined) {
  await sb.rpc("ai_record", {
    _kind: kind,
    _client_id: clientId,
    _model: model,
    _input: usage?.inputTokens ?? 0,
    _output: usage?.outputTokens ?? 0,
  });
}

function parseJson<T>(text: string): T {
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const start = clean.search(/[[{]/);
  return JSON.parse(start > 0 ? clean.slice(start) : clean) as T;
}

const MODE_TEXT: Record<Exclude<CaptionMode, "new">, string> = {
  shorter: "Reescreva as legendas mais curtas (no máximo metade do tamanho), mantendo a ideia central e o gancho.",
  formal: "Reescreva as legendas num tom mais formal e técnico, sem perder a clareza.",
  lighter: "Reescreva as legendas num tom mais leve, próximo e conversado, sem gírias exageradas.",
};

export const generateCaptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown): CaptionInput => {
    const i = input as CaptionInput;
    if (!i?.clientId || typeof i.clientId !== "string") throw new Error("Escolha o cliente do post.");
    if (!i.theme?.trim() && !i.base) throw new Error("Preencha o tema do post.");
    if (!["new", "shorter", "formal", "lighter"].includes(i.mode)) throw new Error("Pedido inválido.");
    return i;
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as unknown as Sb;
    await check(sb, "caption", data.clientId);

    const [{ data: client }, { data: strat }] = await Promise.all([
      sb.from("clients").select("name, trade_name, segment").eq("id", data.clientId).maybeSingle(),
      sb.from("client_strategies").select("fields").eq("client_id", data.clientId).maybeSingle(),
    ]);
    const fields = (strat?.fields ?? {}) as Record<string, string>;
    const strategy = STRATEGY_FIELDS.filter(([k]) => k !== "identity" && fields[k]?.trim())
      .map(([k, label]) => `${label}: ${fields[k].trim().slice(0, 600)}`)
      .join("\n");
    const lawyer = isLawyerSegment(client?.segment);

    const system = [
      "Você é copywriter sênior de social media no Brasil. Escreve legendas de Instagram em português do Brasil, com gancho forte na primeira linha, parágrafos curtos, sem exagero de emojis.",
      lawyer
        ? `O cliente é advogado. Siga à risca o Provimento 205/2021 da OAB:\n- ${OAB_RULES.join("\n- ")}\nTermine a legenda com: \"Conteúdo informativo. Cada caso exige análise individual.\"`
        : "",
      "Responda SOMENTE com JSON válido, sem texto fora dele, no formato:",
      '{"options":[{"caption":"...","cta":"...","hashtags":"#a #b #c"}, ... 3 itens]}',
      "Cada opção deve ter uma abordagem diferente (ex.: pergunta, dado/novidade, passo a passo). Hashtags: 5 a 8, relevantes, sem acentos.",
    ]
      .filter(Boolean)
      .join("\n\n");

    const ctx = [
      `Cliente: ${client?.trade_name || client?.name || "—"}${client?.segment ? ` (${client.segment})` : ""}`,
      strategy ? `Estratégia da conta:\n${strategy}` : "Estratégia da conta: não preenchida.",
      data.format ? `Formato do post: ${data.format}` : "",
      data.headline ? `Título da arte: ${data.headline}` : "",
      data.theme ? `Tema: ${data.theme}` : "",
      data.briefing ? `Briefing: ${data.briefing.slice(0, 2000)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const prompt =
      data.mode === "new" || !data.base
        ? `${ctx}\n\nEscreva 3 opções de legenda com CTA e hashtags.`
        : `${ctx}\n\nLegenda atual:\n"""${data.base.caption}"""\nCTA atual: ${data.base.cta}\n\n${MODE_TEXT[data.mode]} Devolva 3 opções no mesmo formato JSON.`;

    const { model, provider } = aiModel();
    const res = await generateText({ model: provider(model), system, prompt, temperature: 0.8 });
    await record(sb, data.mode === "new" ? "caption" : `caption_${data.mode}`, data.clientId, model, res.usage);

    let options: CaptionOption[] = [];
    try {
      options = parseJson<{ options: CaptionOption[] }>(res.text).options ?? [];
    } catch {
      options = [{ caption: res.text.trim(), cta: "", hashtags: "" }];
    }
    return {
      lawyer,
      options: options.slice(0, 3).map((o) => ({
        caption: String(o.caption ?? "").trim(),
        cta: String(o.cta ?? "").trim(),
        hashtags: String(o.hashtags ?? "").trim(),
      })),
    };
  });

export const suggestReportComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => {
    const i = input as { reportId: string };
    if (!i?.reportId) throw new Error("Relatório não informado.");
    return i;
  })
  .handler(async ({ data, context }) => {
    const sb = context.supabase as unknown as Sb;
    const { data: rep, error } = await sb
      .from("client_reports")
      .select("client_id, report_month, data")
      .eq("id", data.reportId)
      .maybeSingle();
    if (error || !rep) throw new Error("Relatório não encontrado.");
    await check(sb, "report", rep.client_id);

    const [{ data: client }, { data: ads }] = await Promise.all([
      sb.from("clients").select("name, trade_name, segment").eq("id", rep.client_id).maybeSingle(),
      sb.rpc("meta_ads_month", { _client_id: rep.client_id, _month: rep.report_month }),
    ]);
    // tira miniaturas e links do JSON para economizar tokens
    const slim = JSON.stringify(rep.data, (k, v) => (/(thumb|url|permalink|media_id)/i.test(k) ? undefined : v)).slice(0, 8000);
    const month = new Date(`${rep.report_month}T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    const lawyer = isLawyerSegment(client?.segment);

    const system = [
      "Você é a social media responsável pela conta e escreve o comentário do relatório mensal para o cliente, em português do Brasil, em primeira pessoa, tom próximo e profissional.",
      "Use só os números fornecidos; não invente dados. Explique o que funcionou, o que não funcionou e por quê, em 3 a 5 frases curtas.",
      "Depois proponha o próximo passo concreto para o mês seguinte em 1 a 2 frases.",
      lawyer ? "O cliente é advogado: não sugira promessas de resultado nem ações de captação direta (Provimento 205/2021 da OAB)." : "",
      'Responda SOMENTE com JSON: {"comment":"...","next_step":"..."}',
    ]
      .filter(Boolean)
      .join("\n");
    const prompt = `Cliente: ${client?.trade_name || client?.name}\nMês: ${month}\nDados do relatório (JSON): ${slim}\n${ads ? `Anúncios Meta no mês: ${JSON.stringify(ads)}` : ""}`;

    const { model, provider } = aiModel();
    const res = await generateText({ model: provider(model), system, prompt, temperature: 0.5 });
    await record(sb, "report", rep.client_id, model, res.usage);
    try {
      const j = parseJson<{ comment: string; next_step: string }>(res.text);
      return { comment: String(j.comment ?? "").trim(), nextStep: String(j.next_step ?? "").trim() };
    } catch {
      return { comment: res.text.trim(), nextStep: "" };
    }
  });
