import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, Instagram, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { isActiveClient } from "@/lib/active-clients";
import type { Client } from "@/lib/clients";
import { REPORT_STATUS, previousMonthStart, reportMonthLabel, reportMonthTitle, type ReportStatus } from "@/lib/client-report";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Relatório mensal (Lote 12): rascunhos gerados no dia 1 → revisão → envio. */
export const Route = createFileRoute("/_authenticated/relatorios/mensal")({
  validateSearch: (s: Record<string, unknown>): { mes?: string } => ({
    mes: typeof s.mes === "string" && /^\d{4}-\d{2}$/.test(s.mes) ? s.mes : undefined,
  }),
  head: () => ({ meta: [{ title: "Relatório mensal · Relatórios · RSM Gestão de Marketing" }] }),
  component: MonthlyReportPage,
});

type Row = {
  id: string;
  client_id: string;
  status: ReportStatus;
  generated_at: string;
  reviewed_at: string | null;
  sent_at: string | null;
  first_opened_at: string | null;
  open_count: number;
  data: { source?: string };
};

function lastMonths(n: number) {
  const out: string[] = [];
  const now = new Date();
  for (let i = 1; i <= n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

function MonthlyReportPage() {
  const { mes } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const canEdit = hasRole("administrator") || hasRole("team");
  const month = `${mes ?? previousMonthStart().slice(0, 7)}-01`;
  const [withInternal, setWithInternal] = useState(false);

  const clients = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").order("name");
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });
  const reports = useQuery({
    queryKey: ["client-reports", month],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_reports")
        .select("id, client_id, status, generated_at, reviewed_at, sent_at, first_opened_at, open_count, data")
        .eq("report_month", month);
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  const connections = useQuery({
    queryKey: ["instagram-connected-clients"],
    queryFn: async () => {
      const { data, error } = await supabase.from("instagram_connections").select("client_id, status").neq("status", "disconnected");
      if (error) throw error;
      return new Set((data ?? []).map((c) => c.client_id));
    },
  });

  const byClient = useMemo(() => new Map((reports.data ?? []).map((r) => [r.client_id, r])), [reports.data]);
  const rows = useMemo(() => {
    const list = (clients.data ?? []).filter((c) => byClient.has(c.id) || (isActiveClient(c) && (!c.is_internal || withInternal)));
    const order: Record<string, number> = { draft: 0, reviewed: 1, sent: 2 };
    return list.sort((a, b) => {
      const ra = byClient.get(a.id), rb = byClient.get(b.id);
      return (ra ? order[ra.status] : -1) - (rb ? order[rb.status] : -1) || a.name.localeCompare(b.name);
    });
  }, [clients.data, byClient, withInternal]);
  const counts = useMemo(() => {
    const c = { draft: 0, reviewed: 0, sent: 0 };
    for (const r of reports.data ?? []) c[r.status]++;
    return c;
  }, [reports.data]);

  const generateAll = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("generate_monthly_reports", { _month: month, _include_internal: withInternal });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n) => {
      toast.success(n ? `${n} ${n === 1 ? "rascunho criado" : "rascunhos criados"}` : "Todos os clientes já têm relatório neste mês");
      void qc.invalidateQueries({ queryKey: ["client-reports"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const generateOne = useMutation({
    mutationFn: async (clientId: string) => {
      const { data, error } = await supabase.rpc("generate_client_report", { _client_id: clientId, _month: month });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => void navigate({ to: "/relatorios/mensal/$reportId", params: { reportId: id } }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Relatório mensal"
        description="No dia 1, às 6h, o RSM cria um rascunho do mês anterior para cada cliente ativo. Nada é enviado sem a sua revisão."
        actions={
          <Select value={month.slice(0, 7)} onValueChange={(v) => void navigate({ search: { mes: v }, replace: true })}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Mês do relatório">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {lastMonths(12).map((m) => (
                <SelectItem key={m} value={m}>
                  {reportMonthTitle(`${m}-01`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap gap-2 text-sm">
          {(["draft", "reviewed", "sent"] as ReportStatus[]).map((s) => (
            <Badge key={s} variant="outline" className={REPORT_STATUS[s].className}>
              {counts[s]} {counts[s] === 1 ? REPORT_STATUS[s].label.toLowerCase() : { draft: "rascunhos", reviewed: "revisados", sent: "enviados" }[s]}
            </Badge>
          ))}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Checkbox id="incluir-interno" checked={withInternal} onCheckedChange={(v) => setWithInternal(v === true)} />
              <Label htmlFor="incluir-interno" className="text-sm font-normal">
                Incluir cliente interno
              </Label>
            </div>
            <Button onClick={() => generateAll.mutate()} disabled={generateAll.isPending || !hasRole("administrator")} title={hasRole("administrator") ? undefined : "Só o administrador gera os rascunhos de todos os clientes"} className="min-h-11">
              {generateAll.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
              Gerar rascunhos de {reportMonthLabel(month, false)}
            </Button>
          </div>
        )}
      </div>

      {clients.isLoading || reports.isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">Nenhum cliente ativo para este mês.</CardContent>
        </Card>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((c) => {
            const r = byClient.get(c.id);
            const connected = connections.data?.has(c.id);
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-medium">
                    {c.name}
                    {c.is_internal && <span className="ml-2 text-xs text-muted-foreground">(cliente interno)</span>}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Instagram className="h-3.5 w-3.5" aria-hidden /> {connected ? "Instagram conectado" : "Sem Instagram conectado"}
                    </span>
                    {r?.data?.source === "manual" && <span>Métricas manuais</span>}
                    {r?.sent_at && <span>Enviado em {new Date(r.sent_at).toLocaleDateString("pt-BR")}</span>}
                    {r?.sent_at && (
                      <span>
                        {r.first_opened_at
                          ? `Aberto ${r.open_count}× · 1ª vez em ${new Date(r.first_opened_at).toLocaleDateString("pt-BR")}`
                          : "Ainda não aberto"}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {r ? (
                    <>
                      <Badge variant="outline" className={REPORT_STATUS[r.status].className}>
                        {REPORT_STATUS[r.status].label}
                      </Badge>
                      <Button asChild size="sm" variant={r.status === "draft" ? "default" : "outline"} className="min-h-10">
                        <Link to="/relatorios/mensal/$reportId" params={{ reportId: r.id }}>
                          <Eye className="mr-1.5 h-4 w-4" /> {r.status === "draft" ? "Revisar relatório" : "Abrir relatório"}
                        </Link>
                      </Button>
                    </>
                  ) : (
                    canEdit && (
                      <Button size="sm" variant="outline" className="min-h-10" disabled={generateOne.isPending} onClick={() => generateOne.mutate(c.id)}>
                        <RefreshCw className="mr-1.5 h-4 w-4" /> Gerar rascunho
                      </Button>
                    )
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
