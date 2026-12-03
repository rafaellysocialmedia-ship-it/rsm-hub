import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { previousMonthStart, reportMonthLabel } from "@/lib/client-report";

/** Aviso no Início (Lote 12): "<X> relatórios de <mês> prontos para revisar". */
export function ReportsReadyBanner() {
  const month = previousMonthStart();
  const q = useQuery({
    queryKey: ["client-reports-drafts", month],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("client_reports")
        .select("id", { count: "exact", head: true })
        .eq("report_month", month)
        .eq("status", "draft");
      if (error) throw error;
      return count ?? 0;
    },
  });
  const n = q.data ?? 0;
  if (!n) return null;
  return (
    <Link
      to="/relatorios/mensal"
      search={{ mes: month.slice(0, 7) }}
      className="flex items-center justify-between gap-3 rounded-xl border border-brand-accent/30 bg-brand-accent/5 p-4 transition-colors hover:bg-brand-accent/10"
    >
      <span className="flex items-center gap-3">
        <FileText className="h-5 w-5 text-brand-accent" aria-hidden />
        <span className="font-medium">
          {n} {n === 1 ? "relatório" : "relatórios"} de {reportMonthLabel(month, false)} {n === 1 ? "pronto" : "prontos"} para revisar
        </span>
      </span>
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        Revisar <ArrowRight className="h-4 w-4" aria-hidden />
      </span>
    </Link>
  );
}
