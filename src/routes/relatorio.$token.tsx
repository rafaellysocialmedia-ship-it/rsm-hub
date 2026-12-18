import { BrandTheme, useBrand } from "@/hooks/use-brand";
import { fontStack } from "@/lib/brand";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ReportView, type ReportViewProps } from "@/components/reports/report-view";
import { downloadReportPdf, reportPdfName } from "@/components/reports/report-pdf";
import { reportMonthLabel, type ReportData } from "@/lib/client-report";

/** Relatório mensal do cliente (Lote 12). Público: o token basta; vale 90 dias. */
export const Route = createFileRoute("/relatorio/$token")({
  validateSearch: (s: Record<string, unknown>): { pdf?: boolean } => ({ pdf: s.pdf === true || s.pdf === "1" || s.pdf === 1 }),
  head: () => ({
    meta: [
      { title: "Relatório mensal · RSM" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PublicReportPage,
});

type PublicReport = {
  state: "ok" | "invalid" | "expired";
  expires_at?: string;
  report?: { id: string; month: string; data: ReportData; comment: string; next_step: string; hidden: string[] };
  agency?: { name: string; logo_url: string | null };
  thumbs?: Record<string, string>;
};

function PublicReportPage() {
  const { token } = Route.useParams();
  const { pdf } = Route.useSearch();
  const rootRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["public-report", token],
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_client_report", { _token: token });
      if (error) throw error;
      return data as unknown as PublicReport;
    },
  });

  // Conta a abertura (a equipe logada não conta).
  useEffect(() => {
    if (q.data?.state === "ok") void supabase.rpc("public_client_report_opened", { _token: token }).then(() => undefined);
  }, [q.data?.state, token]);

  const download = async () => {
    const el = rootRef.current?.querySelector<HTMLElement>("[data-report-root]");
    if (!el || !q.data?.report) return;
    setBusy(true);
    try {
      await downloadReportPdf(el, reportPdfName(q.data.report.data.client.name, q.data.report.month));
    } catch (e) {
      console.error("[relatorio-pdf]", e);
      window.alert("Não foi possível gerar o PDF neste navegador. Tente de novo ou use Imprimir › Salvar como PDF.");
    } finally {
      setBusy(false);
    }
  };

  // ?pdf=1 (vindo do histórico): baixa assim que a página termina de montar.
  useEffect(() => {
    if (pdf && q.data?.state === "ok") {
      const t = setTimeout(() => void download(), 1200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, q.data?.state]);

  const brand = useBrand();
  const ads = useQuery({
    queryKey: ["public-report-ads", token],
    enabled: q.data?.state === "ok",
    queryFn: async () => {
      const { data } = await supabase.rpc("meta_ads_report_public" as never, { _token: token } as never);
      return (data ?? null) as unknown as ReportViewProps["ads"];
    },
  });

  if (q.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F3FB] text-[var(--brand)]">
        <BrandTheme brand={brand} />
        <Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando relatório" />
      </div>
    );
  }
  if (q.error || !q.data || q.data.state !== "ok" || !q.data.report) {
    const expired = q.data?.state === "expired";
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F3FB] p-6 text-center" style={{ fontFamily: fontStack(brand.font_family) }}>
        <BrandTheme brand={brand} />
        <div className="max-w-sm space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-[var(--brand-accent)]" aria-hidden />
          <h1 className="text-xl font-semibold text-[var(--brand)]">{expired ? "Este link expirou" : "Link inválido"}</h1>
          <p className="text-sm text-[#5E5470]">
            {expired ? "Os links de relatório valem 90 dias. Peça um novo para a sua social media." : "Confira se o link foi copiado inteiro ou peça um novo para a sua social media."}
          </p>
        </div>
      </div>
    );
  }
  const r = q.data.report;
  return (
    <div className="min-h-dvh bg-[#F7F3FB]" ref={rootRef}>
      <BrandTheme brand={brand} />
      <div className="sm:py-6">
        <ReportView data={r.data} comment={r.comment} nextStep={r.next_step} hidden={r.hidden ?? []} thumbs={q.data.thumbs} agency={q.data.agency} brand={brand} ads={ads.data ?? null} />
      </div>
      <div className="sticky bottom-0 border-t border-[#E7DDF1] bg-white/95 p-3 backdrop-blur" style={{ fontFamily: fontStack(brand.font_family) }}>
        <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3">
          <p className="text-xs text-[#7A7090]">
            Relatório de {reportMonthLabel(r.month)}
            {q.data.expires_at ? ` · link válido até ${new Date(q.data.expires_at).toLocaleDateString("pt-BR")}` : ""}
          </p>
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60"
            style={{ background: brand.color_accent }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            Baixar PDF
          </button>
        </div>
      </div>
    </div>
  );
}
