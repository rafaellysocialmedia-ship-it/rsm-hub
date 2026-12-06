import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/billing";
import { dateBR, FREEZE_REASONS, todayFortalezaISO } from "@/lib/client-lifecycle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Report = {
  month: string;
  frozen_in_month: number;
  open_now: number;
  avg_days: number | null;
  reactivated: number;
  renegotiated: number;
  closed: number;
  in_negotiation: number;
  freezes: {
    id: string;
    client_id: string;
    name: string;
    reason: string;
    reason_text: string;
    deliveries: string;
    status: string;
    started_on: string;
    ended_on: string | null;
    review_date: string;
    days: number;
    in_negotiation: number;
  }[];
};

const OUTCOME: Record<string, { label: string; tone: string }> = {
  open: { label: "Congelado", tone: "text-sky-700 dark:text-sky-300" },
  reactivated: { label: "Reativado", tone: "text-emerald-700 dark:text-emerald-300" },
  renegotiated: { label: "Renegociado", tone: "text-emerald-700 dark:text-emerald-300" },
  closed: { label: "Encerrado", tone: "text-red-700 dark:text-red-300" },
};

/** Clientes › Retenção (admin): congelamentos do mês e o que aconteceu com eles. */
export function FreezeReport() {
  const [month, setMonth] = useState(todayFortalezaISO().slice(0, 7));
  const q = useQuery({
    queryKey: ["freeze-report", month],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("freeze_report", { _month: `${month}-01` });
      if (error) throw error;
      return data as unknown as Report;
    },
  });
  const shift = (d: number) => {
    const [y, m] = month.split("-").map(Number);
    const dt = new Date(y, m - 1 + d, 1);
    setMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`);
  };
  const label = new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const r = q.data;
  const stats: [string, string, string?][] = r
    ? [
        ["Congelados no mês", String(r.frozen_in_month), `${r.open_now} congelado${r.open_now === 1 ? "" : "s"} agora`],
        ["Tempo médio congelado", r.avg_days == null ? "—" : `${r.avg_days} dia${r.avg_days === 1 ? "" : "s"}`, "dos que saíram do congelamento no mês"],
        ["Reativaram", String(r.reactivated)],
        ["Renegociaram", String(r.renegotiated)],
        ["Encerraram", String(r.closed)],
        ["Valor em negociação", brl(r.in_negotiation), "cobranças abertas de clientes congelados, hoje"],
      ]
    : [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Clientes congelados</CardTitle>
          <CardDescription>Quantos congelaram, por quanto tempo e como terminou.</CardDescription>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Mês anterior" onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-32 text-center text-sm font-medium capitalize">{label}</span>
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Próximo mês" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {q.error ? (
          <p role="alert" className="text-sm text-destructive">
            {(q.error as Error).message}
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              {(q.isLoading ? Array.from({ length: 6 }, () => ["…", "…"] as [string, string]) : stats).map(([k, v, hint], i) => (
                <div key={i} className="rounded-lg border p-3">
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd>
                  {hint && <dd className="text-[11px] text-muted-foreground">{hint}</dd>}
                </div>
              ))}
            </dl>
            {r && r.freezes.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-1.5 pr-2 font-medium">Cliente</th>
                      <th className="py-1.5 pr-2 font-medium">Motivo</th>
                      <th className="py-1.5 pr-2 font-medium">Período</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Dias</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Em negociação</th>
                      <th className="py-1.5 font-medium">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.freezes.map((f) => (
                      <tr key={f.id} className="border-b last:border-0">
                        <td className="py-1.5 pr-2">
                          <Link to="/clientes/$clientId" params={{ clientId: f.client_id }} className="font-medium hover:text-primary">
                            {f.name}
                          </Link>
                        </td>
                        <td className="py-1.5 pr-2 text-muted-foreground" title={f.reason_text}>
                          {FREEZE_REASONS[f.reason]} · entregas {f.deliveries === "pause" ? "pausadas" : "continuando"}
                        </td>
                        <td className="py-1.5 pr-2 tabular-nums">
                          {dateBR(f.started_on)} → {f.ended_on ? dateBR(f.ended_on) : `revisão ${dateBR(f.review_date)}`}
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{f.days}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{f.status === "open" ? brl(f.in_negotiation) : "—"}</td>
                        <td className={`py-1.5 font-medium ${OUTCOME[f.status]?.tone ?? ""}`}>{OUTCOME[f.status]?.label ?? f.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
