import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { dateBR, EXIT_REASONS } from "@/lib/client-lifecycle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type ExitRow = {
  id: string;
  client_id: string;
  name: string;
  status: "in_progress" | "closed" | "reverted" | "legacy";
  reason: string;
  reason_text: string;
  requested_on: string | null;
  end_date: string | null;
  try_revert: boolean;
};

const STATUS: Record<ExitRow["status"], string> = {
  in_progress: "Em saída",
  closed: "Encerrado",
  reverted: "Revertido",
  legacy: "Encerrado (antes do Lote 15)",
};

/** Clientes › Retenção (admin): motivos de saída e clientes revertidos. */
export function RetentionExitReport() {
  const q = useQuery({
    queryKey: ["retention-exit-report"],
    queryFn: async () => {
      const [rpc, clientsRes, priv] = await Promise.all([
        supabase.rpc("retention_exit_report"),
        supabase.from("clients").select("id,name,trade_name,churn_date").eq("churned", true),
        supabase.from("client_churn_private" as never).select("client_id,churn_reason,churn_notes"),
      ]);
      if (rpc.error) throw rpc.error;
      if (clientsRes.error) throw clientsRes.error;
      const privBy = new Map(
        ((priv.data ?? []) as { client_id: string; churn_reason: string | null; churn_notes: string | null }[]).map((r) => [r.client_id, r]),
      );
      const legacy = {
        data: (clientsRes.data ?? []).map((c) => ({
          ...c,
          churn_reason: privBy.get(c.id)?.churn_reason ?? null,
          churn_notes: privBy.get(c.id)?.churn_notes ?? null,
        })),
      };
      const report = rpc.data as unknown as { exits: ExitRow[] };
      const withExit = new Set(report.exits.map((e) => e.client_id));
      const byLabel = Object.fromEntries(Object.entries(EXIT_REASONS).map(([k, v]) => [v.toLowerCase(), k]));
      const old: ExitRow[] = (legacy.data ?? [])
        .filter((c) => !withExit.has(c.id))
        .map((c) => ({
          id: `legacy-${c.id}`,
          client_id: c.id,
          name: c.trade_name || c.name,
          status: "legacy",
          reason: byLabel[(c.churn_reason ?? "").trim().toLowerCase()] ?? "other",
          reason_text: byLabel[(c.churn_reason ?? "").trim().toLowerCase()] ? (c.churn_notes ?? "") : (c.churn_reason ?? ""),
          requested_on: null,
          end_date: c.churn_date,
          try_revert: false,
        }));
      return [...report.exits, ...old];
    },
  });
  const rows = q.data ?? [];
  const lost = rows.filter((r) => r.status !== "reverted");
  const reverted = rows.filter((r) => r.status === "reverted");
  const tried = rows.filter((r) => r.try_revert);
  const byReason = Object.keys(EXIT_REASONS).map((k) => ({ key: k, n: lost.filter((r) => r.reason === k).length }));
  const max = Math.max(1, ...byReason.map((b) => b.n));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Saídas de clientes</CardTitle>
        <CardDescription>
          {q.isLoading
            ? "Carregando…"
            : `${lost.length} saída${lost.length === 1 ? "" : "s"} · ${reverted.length} revertida${reverted.length === 1 ? "" : "s"}${
                tried.length ? ` de ${tried.length} com tentativa de reverter` : ""
              }`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        {q.error ? (
          <p role="alert" className="text-sm text-destructive">
            {(q.error as Error).message}
          </p>
        ) : (
          <>
            <section aria-label="Motivos de saída">
              <h4 className="mb-2 text-sm font-medium">Motivos</h4>
              <ul className="space-y-2">
                {byReason.map((b) => (
                  <li key={b.key} className="grid grid-cols-[110px_1fr_28px] items-center gap-2 text-sm">
                    <span className="truncate text-muted-foreground">{EXIT_REASONS[b.key]}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(b.n / max) * 100}%` }} />
                    </span>
                    <span className="text-right font-medium tabular-nums">{b.n}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-label="Lista de saídas" className="min-w-0">
              <h4 className="mb-2 text-sm font-medium">Histórico</h4>
              {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma saída registrada.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="py-1.5 pr-2 font-medium">Cliente</th>
                        <th className="py-1.5 pr-2 font-medium">Motivo</th>
                        <th className="py-1.5 pr-2 font-medium">Data final</th>
                        <th className="py-1.5 font-medium">Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="py-1.5 pr-2">
                            <Link to="/clientes/$clientId" params={{ clientId: r.client_id }} className="font-medium hover:text-primary">
                              {r.name}
                            </Link>
                          </td>
                          <td className="py-1.5 pr-2 text-muted-foreground" title={r.reason_text}>
                            {EXIT_REASONS[r.reason] ?? r.reason}
                            {r.reason_text ? ` · ${r.reason_text.slice(0, 40)}` : ""}
                          </td>
                          <td className="py-1.5 pr-2 tabular-nums">{r.end_date ? dateBR(r.end_date) : "—"}</td>
                          <td className="py-1.5">
                            <span
                              className={
                                r.status === "reverted"
                                  ? "font-medium text-emerald-700 dark:text-emerald-300"
                                  : r.status === "in_progress"
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-muted-foreground"
                              }
                            >
                              {STATUS[r.status]}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
