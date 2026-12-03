import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, FileText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { REPORT_STATUS, reportMonthLabel, reportUrl, type ReportStatus } from "@/lib/client-report";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** Aba Relatórios da ficha do cliente (Lote 12): relatórios mensais, com link e PDF dos enviados. */
export function ClientReportHistory({ clientId }: { clientId: string }) {
  const q = useQuery({
    queryKey: ["client-report-history", clientId],
    queryFn: async () => {
      const [{ data, error }, links] = await Promise.all([
        supabase
          .from("client_reports")
          .select("id, report_month, status, sent_at, first_opened_at, open_count")
          .eq("client_id", clientId)
          .order("report_month", { ascending: false }),
        supabase.rpc("client_report_links", { _client_id: clientId }),
      ]);
      if (error) throw error;
      const byReport = new Map((links.data ?? []).map((l) => [l.report_id, l]));
      return (data ?? []).map((r) => ({ ...r, link: byReport.get(r.id) ?? null })) as {
        id: string;
        report_month: string;
        status: ReportStatus;
        sent_at: string | null;
        first_opened_at: string | null;
        open_count: number;
        link: { token: string; expires_at: string } | null;
      }[];
    },
  });

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-medium">
          <FileText className="h-4 w-4" aria-hidden /> Relatórios mensais
        </h3>
        <Button asChild size="sm" variant="ghost">
          <Link to="/relatorios/mensal">Todos os relatórios</Link>
        </Button>
      </div>
      {q.isLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : !q.data?.length ? (
        <p className="text-sm text-muted-foreground">Nenhum relatório ainda. O rascunho do mês anterior é criado no dia 1, às 6h.</p>
      ) : (
        <ul className="divide-y">
          {q.data.map((r) => {
            const url = r.link && new Date(r.link.expires_at) > new Date() ? reportUrl(r.link.token) : null;
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium capitalize">{reportMonthLabel(r.report_month)}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.sent_at ? `Enviado em ${new Date(r.sent_at).toLocaleDateString("pt-BR")}` : "Ainda não enviado"}
                    {r.sent_at && (r.first_opened_at ? ` · aberto ${r.open_count}×` : " · ainda não aberto")}
                    {r.link && !url && " · link expirado"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={REPORT_STATUS[r.status].className}>
                    {REPORT_STATUS[r.status].label}
                  </Badge>
                  {url && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-10"
                        onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copiado"))}
                      >
                        <Copy className="mr-1.5 h-4 w-4" /> Link
                      </Button>
                      <Button asChild size="sm" variant="outline" className="min-h-10">
                        <a href={`${url}?pdf=1`} target="_blank" rel="noreferrer">
                          <Download className="mr-1.5 h-4 w-4" /> PDF
                        </a>
                      </Button>
                    </>
                  )}
                  <Button asChild size="sm" variant="ghost" className="min-h-10">
                    <Link to="/relatorios/mensal/$reportId" params={{ reportId: r.id }}>
                      <ExternalLink className="mr-1.5 h-4 w-4" /> Abrir
                    </Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
