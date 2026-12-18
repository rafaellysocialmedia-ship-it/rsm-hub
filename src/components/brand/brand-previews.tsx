import { useMemo, useState } from "react";
import { BarChart3, CheckCircle2, FileText, Home, Lock, Mail, MessageSquare, Monitor, PenLine } from "lucide-react";

import { approvalEmailHtml } from "@/lib/approval-email-html";
import { fontStack, logoDark, logoLight, type Brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "login", label: "Login", icon: Lock },
  { key: "portal", label: "Portal do cliente", icon: Monitor },
  { key: "aprovacao", label: "Link de aprovação", icon: CheckCircle2 },
  { key: "relatorio", label: "Relatório mensal", icon: BarChart3 },
  { key: "email", label: "E-mail", icon: Mail },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Prévia ao vivo: muda junto com o formulário, antes de salvar. */
export function BrandPreviews({ brand }: { brand: Brand }) {
  const [tab, setTab] = useState<Tab>("login");
  const font = fontStack(brand.font_family);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Prévia">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors",
              tab === t.key ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
            )}
          >
            <t.icon className="h-3.5 w-3.5" aria-hidden /> {t.label}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border bg-muted/30" style={{ fontFamily: font }} data-brand-preview={tab}>
        {tab === "login" && <LoginPreview brand={brand} />}
        {tab === "portal" && <PortalPreview brand={brand} />}
        {tab === "aprovacao" && <ApprovalPreview brand={brand} />}
        {tab === "relatorio" && <ReportPreview brand={brand} />}
        {tab === "email" && <EmailPreview brand={brand} />}
      </div>
    </div>
  );
}

function LoginPreview({ brand }: { brand: Brand }) {
  return (
    <div className="grid h-[340px] grid-cols-2 bg-white">
      <div className="flex flex-col justify-between p-5 text-white" style={{ background: brand.color_base }}>
        <img src={logoDark(brand)} alt="" className="h-auto max-h-16 w-28 object-contain object-left" />
        <div className="space-y-2">
          <p className="text-lg font-semibold leading-tight">Gestão premium para agências de social media.</p>
          <p className="text-[11px] text-white/75">Centralize clientes, equipe e operações em uma única plataforma.</p>
        </div>
        <p className="text-[10px] text-white/60">© {new Date().getFullYear()} {brand.agency_name}</p>
      </div>
      <div className="flex items-center justify-center p-5">
        <div className="w-full max-w-[220px] space-y-3">
          <img src={logoLight(brand)} alt="" className="h-auto max-h-12 w-24 object-contain object-left" />
          <p className="text-sm font-semibold text-[#1f1b2d]">Entrar</p>
          <div className="h-8 rounded-md border bg-white" />
          <div className="h-8 rounded-md border bg-white" />
          <div className="flex h-8 items-center justify-center rounded-md text-xs font-semibold text-white" style={{ background: brand.color_base }}>
            Entrar
          </div>
          <p className="text-center text-[11px] font-medium" style={{ color: brand.color_accent }}>
            Esqueci minha senha
          </p>
        </div>
      </div>
    </div>
  );
}

function PortalPreview({ brand }: { brand: Brand }) {
  const items = [
    { label: "Início", icon: Home, active: true },
    { label: "Conteúdos", icon: PenLine },
    { label: "Solicitações", icon: MessageSquare },
    { label: "Resultados", icon: BarChart3 },
    { label: "Documentos", icon: FileText },
  ];
  return (
    <div className="flex h-[340px] bg-white text-[#1f1b2d]">
      <aside className="w-36 shrink-0 space-y-1 border-r bg-[#faf9fb] p-2">
        <div className="mb-3 flex h-12 items-center justify-center">
          <img src={brand.logo_light_url || "/rsm-symbol.png"} alt="" className="h-10 w-auto max-w-[110px] object-contain" />
        </div>
        {items.map((i) => (
          <div
            key={i.label}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px]"
            style={i.active ? { background: brand.color_base, color: "#fff" } : undefined}
          >
            <i.icon className="h-3.5 w-3.5" aria-hidden /> {i.label}
          </div>
        ))}
      </aside>
      <div className="flex-1 space-y-3 p-4">
        <p className="text-xs text-muted-foreground">{brand.agency_name} · Portal do cliente</p>
        <p className="text-base font-semibold">Olá, Dra. Ana!</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border p-3">
            <p className="text-[11px] text-muted-foreground">Para aprovar</p>
            <p className="text-xl font-semibold" style={{ color: brand.color_base }}>4</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-[11px] text-muted-foreground">Publicados no mês</p>
            <p className="text-xl font-semibold" style={{ color: brand.color_base }}>12</p>
          </div>
        </div>
        <div className="inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold text-white" style={{ background: brand.color_base }}>
          Ver conteúdos para aprovar
        </div>
        <p className="text-[11px]">
          <span className="font-medium underline" style={{ color: brand.color_accent }}>
            Abrir relatório de novembro
          </span>
        </p>
      </div>
    </div>
  );
}

function ApprovalPreview({ brand }: { brand: Brand }) {
  return (
    <div className="h-[340px] overflow-hidden bg-white text-[#1f1b2d]">
      <div className="flex items-center gap-2 border-b px-4 py-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">AN</div>
        <div>
          <p className="text-xs font-semibold">Dra. Ana Souza</p>
          <p className="text-[10px] text-muted-foreground">{brand.agency_name} · aprovação de conteúdos</p>
        </div>
      </div>
      <div className="mx-auto max-w-[300px] space-y-2 p-4">
        <div className="aspect-[4/3] rounded-lg" style={{ background: `linear-gradient(135deg, ${brand.color_base}, ${brand.color_accent})` }} />
        <p className="text-[11px] text-muted-foreground">Post · terça, 13/01</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex h-8 items-center justify-center rounded-md text-xs font-semibold text-white" style={{ background: brand.color_base }}>
            Aprovar
          </div>
          <div className="flex h-8 items-center justify-center rounded-md border text-xs font-medium">Pedir ajuste</div>
        </div>
        {brand.whatsapp_support && (
          <p className="pt-1 text-center text-[10px] text-muted-foreground">
            Dúvidas? <span className="font-medium underline" style={{ color: brand.color_base }}>Falar com {brand.agency_name} no WhatsApp</span>
          </p>
        )}
      </div>
    </div>
  );
}

function ReportPreview({ brand }: { brand: Brand }) {
  return (
    <div className="h-[340px] space-y-3 overflow-hidden bg-[#F7F3FB] p-4">
      <div className="rounded-2xl p-4 text-white" style={{ background: `linear-gradient(135deg, ${brand.color_base} 0%, ${brand.color_accent} 130%)` }}>
        <div className="flex items-center justify-between">
          <img src={logoDark(brand)} alt="" className="h-6 w-auto object-contain" />
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">Relatório mensal</span>
        </div>
        <p className="mt-5 text-lg font-semibold">Dra. Ana Souza</p>
        <p className="text-[11px] text-white/80">Novembro de 2026</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Alcance", "18.420"],
          ["Interações", "1.032"],
          ["Seguidores", "+86"],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-[#E7DDF1] bg-white p-2.5">
            <p className="text-[10px] text-[#5E5470]">{l}</p>
            <p className="text-base font-semibold" style={{ color: brand.color_base }}>{v}</p>
          </div>
        ))}
      </div>
      <div className="h-2 rounded-full bg-[#EDE5F5]">
        <div className="h-2 w-2/3 rounded-full" style={{ background: brand.color_accent }} />
      </div>
      <p className="text-center text-[10px] text-[#7A7090]">{brand.agency_name} · relatório de novembro · o PDF usa as mesmas cores</p>
    </div>
  );
}

function EmailPreview({ brand }: { brand: Brand }) {
  const html = useMemo(
    () =>
      approvalEmailHtml(
        "Oi, Dra. Ana! Os conteúdos de janeiro estão prontos para sua aprovação 💜✨\nSão 8 posts. Você consegue ver, aprovar ou pedir ajuste aqui: https://portal.exemplo.com/review/abc\nPode me dar um retorno até sexta, 09/01?\nObrigada!",
        "https://portal.exemplo.com/review/abc",
        "Dra. Ana Souza",
        brand,
      ),
    [brand],
  );
  return <iframe title="Prévia do e-mail" srcDoc={html} className="h-[340px] w-full bg-white" sandbox="" />;
}
