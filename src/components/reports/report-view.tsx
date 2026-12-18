import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ExternalLink, ImageOff, Instagram, Minus, Sparkles, Star } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ClientLogo } from "@/components/clients/client-logo";
import {
  captionTitle,
  fmtBRL,
  fmtInt,
  pctChange,
  reportMonthLabel,
  reportMonthTitle,
  type ReportData,
  type ReportTopPost,
} from "@/lib/client-report";
import { cn } from "@/lib/utils";
import { DEFAULT_BRAND, fontStack, type Brand } from "@/lib/brand";

/** Cores da marca: vêm de Configurações › Marca (Lote 17). Padrão: #42145D, #9100E6, Poppins. */
const BASE = "var(--report-base)";
const ACCENT = "var(--report-accent)";

/** Mistura duas cores hex (0 = a, 1 = b). */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

export type ReportViewProps = {
  data: ReportData;
  comment: string;
  nextStep: string;
  hidden: string[];
  thumbs?: Record<string, string | null>;
  agency?: { name: string; logo_url: string | null };
  /** Marca da agência; sem ela, a marca RSM. */
  brand?: Brand;
  /** Números do Meta Ads no mês (Lote 18); quando existem, substituem os de tráfego cadastrados à mão. */
  ads?: { spend: number; reach: number; clicks: number; leads: number; impressions: number; campaigns: number } | null;
  /** Na revisão, seções escondidas aparecem apagadas em vez de sumir. */
  showHidden?: boolean;
  /** Avisos de revisão (ex.: comentário vazio) só na tela da equipe. */
  staff?: boolean;
};

export function ReportView({ data, comment, nextStep, hidden, thumbs = {}, agency, brand: brandProp, ads, showHidden = false, staff = false }: ReportViewProps) {
  const brand = brandProp ?? DEFAULT_BRAND;
  const isDefault = brand.color_base === DEFAULT_BRAND.color_base && brand.color_accent === DEFAULT_BRAND.color_accent;
  const vars = {
    "--report-base": brand.color_base,
    "--report-accent": brand.color_accent,
    // Tom do meio do degradê da capa (o mesmo de antes quando a marca é a RSM).
    "--report-mid": isDefault ? "#5B1C80" : mix(brand.color_base, brand.color_accent, 0.35),
  } as React.CSSProperties;
  const logo = brandProp?.logo_dark_url || agency?.logo_url || null;
  const agencyName = brandProp?.agency_name ?? agency?.name ?? "RSM Marketing";
  const isHidden = (k: string) => hidden.includes(k);
  const wrap = (k: string, node: React.ReactNode) => {
    if (!isHidden(k)) return node;
    if (!showHidden) return null;
    return (
      <div className="relative opacity-40" aria-label="Seção escondida">
        <span className="absolute right-3 top-3 z-10 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--report-base)] shadow">
          Escondida no envio
        </span>
        {node}
      </div>
    );
  };
  const month = reportMonthLabel(data.month);
  const prevMonth = reportMonthLabel(data.previous_month, false);
  const hasInstagram = data.source === "instagram";
  const hasMetrics = data.source !== "none" && !!data.summary;
  const top = data.top ?? [];
  const highlight = top[0];

  return (
    <article
      className="mx-auto w-full max-w-[760px] space-y-4 bg-[#F7F3FB] pb-6 text-[#1F1530]"
      style={{ ...vars, fontFamily: fontStack(brand.font_family) }}
      data-report-root
    >
      {/* a) Capa */}
      <header className="overflow-hidden rounded-b-3xl px-6 pb-8 pt-6 text-white sm:rounded-3xl" style={{ background: `linear-gradient(135deg, ${BASE} 0%, var(--report-mid) 60%, ${ACCENT} 130%)` }}>
        <div className="flex items-center justify-between gap-3">
          {logo ? (
            <img src={logo} alt={agencyName} className="h-8 w-auto object-contain" crossOrigin="anonymous" />
          ) : (
            <img src="/rsm-logo-white.png" alt={agencyName} className="h-8 w-auto object-contain" />
          )}
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">Relatório mensal</span>
        </div>
        <div className="mt-8 flex items-center gap-4">
          <ClientLogo path={data.client.logo} name={data.client.name} className="h-16 w-16 border-2 border-white/40 bg-white text-[var(--report-base)]" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{data.client.name}</h1>
            <p className="mt-1 text-sm text-white/80">
              {reportMonthTitle(data.month)}
              {data.instagram.username ? ` · @${data.instagram.username}` : ""}
            </p>
          </div>
        </div>
      </header>

      <div className="space-y-4 px-4 sm:px-0">
        {!hasInstagram && (
          <Card>
            <div className="flex gap-3">
              <Instagram className="mt-0.5 h-5 w-5 shrink-0" style={{ color: ACCENT }} aria-hidden />
              <div className="text-sm leading-relaxed">
                <p className="font-semibold">Instagram ainda não conectado</p>
                <p className="mt-1 text-[#5E5470]">
                  {hasMetrics
                    ? "Os números abaixo foram registrados manualmente pela equipe. "
                    : "Este relatório mostra as entregas do mês. "}
                  Conectando o Instagram à RSM, o alcance, o engajamento e as melhores publicações aparecem aqui todo mês, automaticamente.
                </p>
              </div>
            </div>
          </Card>
        )}

        {/* b) Resumo em 4 números */}
        {hasMetrics &&
          wrap(
            "summary",
            <Section title="Resumo do mês" badge={data.source === "manual" ? "Manual" : undefined}>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Alcance" value={data.summary!.reach} prev={data.previous?.reach} prevMonth={prevMonth} estimated={hasInstagram} />
                <Stat label="Engajamento" value={data.summary!.engagement} prev={data.previous?.engagement} prevMonth={prevMonth} />
                <Stat
                  label="Seguidores ganhos"
                  value={data.summary!.followers_gained}
                  prev={data.previous?.followers_gained}
                  prevMonth={prevMonth}
                  note={data.summary!.followers_method === "posts" ? "vindos dos posts" : undefined}
                />
                <Stat label="Publicações" value={data.summary!.posts} prev={data.previous?.posts} prevMonth={prevMonth} />
              </div>
              {hasInstagram && (
                <p className="mt-3 text-xs text-[#7A7090]">Alcance: valor estimado pela Meta. Engajamento = curtidas, comentários, salvamentos e compartilhamentos.</p>
              )}
            </Section>,
          )}

        {/* c) Entregas do plano */}
        {wrap(
          "deliveries",
          <Section title="Entregas do plano">
            <div className="space-y-3">
              <Delivery label="posts" done={data.deliveries.posts_done} contracted={data.deliveries.posts_contracted} />
              {(data.deliveries.videos_contracted > 0 || data.deliveries.videos_done > 0) && (
                <Delivery label="vídeos" done={data.deliveries.videos_done} contracted={data.deliveries.videos_contracted} />
              )}
            </div>
            {data.deliveries.total_contracted > 0 && (
            <p className="mt-3 text-sm text-[#5E5470]">
              Saldo de posts:{" "}
              <strong className="text-[#1F1530]">
                {data.deliveries.balance > 0
                  ? `${data.deliveries.balance} a favor`
                  : data.deliveries.balance < 0
                    ? `${Math.abs(data.deliveries.balance)} além do plano`
                    : "em dia"}
              </strong>
            </p>
            )}
          </Section>,
        )}

        {/* d) Top 3 publicações */}
        {hasInstagram &&
          top.length > 0 &&
          wrap(
            "top",
            <Section title="Top 3 publicações do mês" subtitle="Por engajamento">
              <ol className="space-y-3">
                {top.map((p, i) => (
                  <TopPost key={p.media_id} post={p} rank={i + 1} thumb={thumbs[p.media_id] ?? null} />
                ))}
              </ol>
            </Section>,
          )}

        {/* e) Evolução de seguidores */}
        {hasInstagram && wrap("followers", <FollowersSection data={data} accent={brand.color_accent} />)}

        {/* f) Melhor formato */}
        {hasInstagram &&
          data.best_format &&
          wrap(
            "format",
            <Section title="Melhor formato do mês" subtitle="Pela média de alcance por publicação">
              <p className="text-2xl font-semibold" style={{ color: BASE }}>
                {data.best_format.kind}
              </p>
              <ul className="mt-3 space-y-2">
                {data.formats.map((f) => {
                  const max = Math.max(...data.formats.map((x) => x.avg_reach), 1);
                  return (
                    <li key={f.kind} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span>
                          {f.kind} <span className="text-[#7A7090]">· {f.posts} {f.posts === 1 ? "post" : "posts"}</span>
                        </span>
                        <span className="tabular-nums">{fmtInt(f.avg_reach)} de alcance médio</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-[#EDE5F5]">
                        <div className="h-2 rounded-full" style={{ width: `${Math.max(4, (f.avg_reach / max) * 100)}%`, background: f.kind === data.best_format!.kind ? ACCENT : "#C7B3DB" }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Section>,
          )}

        {/* g) Tráfego pago */}
        {ads
          ? wrap(
              "traffic",
              <Section title="Tráfego pago" subtitle="Anúncios na Meta (Facebook e Instagram)">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <MiniStat label="Investimento" value={fmtBRL(Number(ads.spend))} />
                  <MiniStat label="Leads" value={fmtInt(Number(ads.leads))} />
                  <MiniStat label="Custo por lead" value={Number(ads.leads) > 0 ? fmtBRL(Number(ads.spend) / Number(ads.leads)) : "—"} />
                  <MiniStat label="Cliques" value={fmtInt(Number(ads.clicks))} />
                  <MiniStat label="CTR" value={Number(ads.impressions) > 0 ? `${((Number(ads.clicks) / Number(ads.impressions)) * 100).toFixed(2).replace(".", ",")}%` : "—"} />
                  <MiniStat label="Campanhas" value={fmtInt(Number(ads.campaigns))} />
                </div>
              </Section>,
            )
          : data.traffic &&
            wrap(
              "traffic",
              <Section title="Tráfego pago">
                <div className="grid grid-cols-3 gap-3">
                  <MiniStat label="Investimento" value={fmtBRL(data.traffic.spend)} />
                  <MiniStat label="Leads" value={fmtInt(data.traffic.leads)} />
                  <MiniStat label="Custo por lead" value={fmtBRL(data.traffic.cpl)} />
                </div>
              </Section>,
            )}

        {/* h) Comentário da social media */}
        {wrap(
          "comment",
          comment.trim() ? (
            <Section title="Comentário da sua social media">
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{comment}</p>
            </Section>
          ) : staff ? (
            <Section title="Comentário da sua social media">
              <p className="text-sm text-[#7A7090]">Escreva o comentário ao lado. Ele é obrigatório antes de marcar como revisado.</p>
            </Section>
          ) : null,
        )}

        {/* i) Destaque do mês + próximo passo */}
        {wrap(
          "highlight",
          (highlight && hasInstagram) || nextStep.trim() ? (
            <section className="overflow-hidden rounded-2xl text-white" style={{ background: `linear-gradient(135deg, ${BASE}, ${ACCENT})` }}>
              {highlight && hasInstagram && (
                <div className="p-5">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/80">
                    <Star className="h-4 w-4" aria-hidden /> Destaque do mês
                  </p>
                  <div className="mt-3 flex gap-4">
                    <Thumb url={thumbs[highlight.media_id] ?? null} className="h-24 w-24 rounded-xl" />
                    <div className="min-w-0">
                      <p className="text-sm text-white/80">{highlight.kind}</p>
                      <p className="mt-1 font-semibold leading-snug">{captionTitle(highlight.caption, 12) || "Publicação do mês"}</p>
                      <p className="mt-2 text-sm text-white/85">
                        {fmtInt(highlight.reach)} de alcance · {fmtInt(highlight.engagement)} interações
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {nextStep.trim() && (
                <div className="border-t border-white/20 bg-white/10 p-5">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/80">
                    <Sparkles className="h-4 w-4" aria-hidden /> Próximo passo
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{nextStep}</p>
                </div>
              )}
            </section>
          ) : staff ? (
            <Section title="Destaque do mês e próximo passo">
              <p className="text-sm text-[#7A7090]">Preencha o próximo passo ao lado.</p>
            </Section>
          ) : null,
        )}

        <footer className="pt-2 text-center text-xs text-[#7A7090]">
          {agencyName} · relatório de {month}
          {data.instagram.last_sync_at && hasInstagram
            ? ` · dados do Instagram de ${new Date(data.generated_at).toLocaleDateString("pt-BR")}`
            : ""}
        </footer>
      </div>
    </article>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-[#E7DDF1] bg-white p-5 shadow-sm">{children}</div>;
}

function Section({ title, subtitle, badge, children }: { title: string; subtitle?: string; badge?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#E7DDF1] bg-white p-5 shadow-sm" style={{ breakInside: "avoid" }}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold" style={{ color: BASE }}>
          {title}
        </h2>
        {subtitle && <p className="text-xs text-[#7A7090]">{subtitle}</p>}
        {badge && <span className="rounded-full border border-[#D9C9EA] bg-[#F4EDFA] px-2 py-0.5 text-[11px] font-medium text-[var(--report-base)]">{badge}</span>}
      </div>
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
  prev,
  prevMonth,
  estimated,
  note,
}: {
  label: string;
  value: number | null | undefined;
  prev: number | null | undefined;
  prevMonth: string;
  estimated?: boolean;
  note?: string;
}) {
  const pct = pctChange(value, prev);
  const Icon = pct == null || pct === 0 ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="rounded-xl bg-[#F7F3FB] p-3">
      <p className="text-xs text-[#5E5470]">
        {label}
        {estimated ? " *" : ""}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: BASE }}>
        {value != null && value > 0 && label === "Seguidores ganhos" ? "+" : ""}
        {fmtInt(value)}
      </p>
      {note && <p className="text-[11px] text-[#7A7090]">{note}</p>}
      <p className="mt-1 flex items-start gap-1 text-xs text-[#7A7090]">
        <Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
        {pct == null ? `sem comparação com ${prevMonth}` : `${pct > 0 ? "+" : ""}${pct}% vs ${prevMonth}`}
      </p>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#F7F3FB] p-3">
      <p className="text-xs text-[#5E5470]">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums" style={{ color: BASE }}>
        {value}
      </p>
    </div>
  );
}

function Delivery({ label, done, contracted }: { label: string; done: number; contracted: number }) {
  const pct = contracted > 0 ? Math.min(100, (done / contracted) * 100) : done > 0 ? 100 : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>
          <strong className="text-lg" style={{ color: BASE }}>
            {done}
          </strong>{" "}
          {contracted > 0 ? `de ${contracted} ${label}` : `${label} entregues`}
        </span>
        {contracted > 0 && <span className="text-xs text-[#7A7090]">{Math.round((done / contracted) * 100)}%</span>}
      </div>
      <div className="mt-1 h-2.5 rounded-full bg-[#EDE5F5]">
        <div className="h-2.5 rounded-full" style={{ width: `${pct}%`, background: ACCENT }} />
      </div>
    </div>
  );
}

function Thumb({ url, className }: { url: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <div className={cn("flex shrink-0 items-center justify-center bg-[#EDE5F5] text-[#9A8AB0]", className)} aria-hidden>
        <ImageOff className="h-6 w-6" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("shrink-0 object-cover", className)}
    />
  );
}

function TopPost({ post, rank, thumb }: { post: ReportTopPost; rank: number; thumb: string | null }) {
  return (
    <li className="flex gap-3 rounded-xl border border-[#EFE7F7] p-3">
      <div className="relative">
        <Thumb url={thumb} className="h-20 w-20 rounded-lg" />
        <span className="absolute -left-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: ACCENT }}>
          {rank}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-[#7A7090]">
          {post.kind} · {new Date(post.posted_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm font-medium leading-snug">{captionTitle(post.caption, 14) || "Publicação"}</p>
        <p className="mt-1 text-xs text-[#5E5470]">
          <strong className="text-[#1F1530]">{fmtInt(post.reach)}</strong> de alcance ·{" "}
          <strong className="text-[#1F1530]">{fmtInt(post.engagement)}</strong> interações
        </p>
        {post.permalink && (
          <a href={post.permalink} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium underline" style={{ color: ACCENT }}>
            Ver no Instagram <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
      </div>
    </li>
  );
}

function FollowersSection({ data, accent }: { data: ReportData; accent: string }) {
  const series = data.followers_series ?? [];
  if (series.length < 2) {
    const since = data.instagram.connected_at ? new Date(data.instagram.connected_at).toLocaleDateString("pt-BR") : null;
    return (
      <Section title="Evolução de seguidores">
        <p className="text-sm leading-relaxed text-[#5E5470]">
          A Meta não libera o histórico de seguidores de antes da conexão.
          {since ? ` O acompanhamento diário começou em ${since}` : " O acompanhamento diário começa na conexão"} e o gráfico aparece a partir do próximo relatório.
          {data.summary?.followers_method === "posts" ? " Neste mês, o ganho mostrado no resumo é o de seguidores que vieram pelos posts." : ""}
        </p>
      </Section>
    );
  }
  const rows = series.map((p) => ({ dia: p.day.slice(8, 10) + "/" + p.day.slice(5, 7), seguidores: p.followers }));
  const min = Math.min(...series.map((s) => s.followers));
  const max = Math.max(...series.map((s) => s.followers));
  return (
    <Section title="Evolução de seguidores" subtitle={`${fmtInt(series[0].followers)} → ${fmtInt(series[series.length - 1].followers)}`}>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="#EFE7F7" vertical={false} />
            <XAxis dataKey="dia" tick={{ fontSize: 11, fill: "#7A7090" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <YAxis domain={[Math.max(0, min - 5), max + 5]} tick={{ fontSize: 11, fill: "#7A7090" }} tickLine={false} axisLine={false} width={44} />
            <Tooltip formatter={(v: number) => [fmtInt(v), "Seguidores"]} />
            <Line type="monotone" dataKey="seguidores" stroke={accent} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Section>
  );
}
