import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, CalendarClock, FileSearch, Handshake, Send } from "lucide-react";

import { useCharges, useContracts, useFinanceAccess, useFinanceClients } from "@/hooks/use-finance";
import { brl } from "@/lib/billing";
import { daysBetween, todayLocalISO } from "@/lib/finance-alerts";
import { dateBR, type FinanceCharge } from "@/lib/finance-core";
import { RenegotiateDialog } from "@/components/finance/charge-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Início (Lote 13): cobranças vencidas, comprovantes a conferir, 1ª cobrança a liberar e renovações. */
export function BillingHomeCard() {
  const access = useFinanceAccess();
  const charges = useCharges();
  const contracts = useContracts();
  const { data: clients = [] } = useFinanceClients();
  const [renegotiating, setRenegotiating] = useState<FinanceCharge | null>(null);
  const today = todayLocalISO();
  const name = (id: string) => clients.find((c) => c.id === id)?.name ?? "Cliente";

  const view = useMemo(() => {
    const open = (charges.data ?? []).filter((c) => c.status === "pending" || c.status === "overdue");
    const overdue = open
      .filter((c) => c.due_date < today && c.billing_stage === "released")
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    return {
      overdue,
      overdueTotal: overdue.reduce((s, c) => s + Number(c.amount), 0),
      late7: overdue.filter((c) => daysBetween(c.due_date, today) >= 7),
      toCheck: open.filter((c) => c.billing_stage === "to_check"),
      review: open.filter((c) => c.billing_stage === "review"),
      renewals: (contracts.data ?? []).filter(
        (c) => c.status === "active" && c.end_date && c.end_date >= today && daysBetween(today, c.end_date) <= 15,
      ),
    };
  }, [charges.data, contracts.data, today]);

  if (!access.canView) return null;
  const { overdue, overdueTotal, late7, toCheck, review, renewals } = view;
  if (!overdue.length && !toCheck.length && !review.length && !renewals.length) return null;

  return (
    <Card className="border-red-500/20">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-4 w-4 text-red-600" aria-hidden /> Cobranças vencidas
        </CardTitle>
        {overdue.length > 0 && (
          <Button asChild size="sm" className="gap-1.5">
            <Link to="/financeiro/receber" search={{ status: "overdue" }}>
              Ver e cobrar <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Vencidas"
            value={overdue.length ? brl(overdueTotal) : "Nenhuma"}
            hint={overdue.length ? `${overdue.length} cobrança${overdue.length === 1 ? "" : "s"}` : "Tudo em dia"}
            tone={overdue.length ? "danger" : "neutral"}
          />
          <StatLink
            label="Comprovantes para conferir"
            count={toCheck.length}
            status="to_check"
            icon={<FileSearch className="h-4 w-4" aria-hidden />}
          />
          <StatLink
            label="1ª cobrança aguardando revisão"
            count={review.length}
            status="review"
            icon={<Send className="h-4 w-4" aria-hidden />}
          />
        </div>

        {late7.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Vencidas há 7 dias ou mais</p>
            <ul className="divide-y rounded-lg border">
              {late7.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{name(c.client_id)}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {brl(c.amount)} · venceu em {dateBR(c.due_date)} ({daysBetween(c.due_date, today)} dias)
                    </span>
                  </span>
                  {access.canEdit && (
                    <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setRenegotiating(c)}>
                      <Handshake className="h-3.5 w-3.5" aria-hidden /> Renegociar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {renewals.length > 0 && (
          <div className="space-y-2">
            {renewals.map((c) => (
              <Link
                key={c.id}
                to="/financeiro/contratos"
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm hover:bg-amber-500/10"
              >
                <span className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-amber-600" aria-hidden />
                  Contrato de {name(c.client_id)} termina em {dateBR(c.end_date)}: renovar?
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
      <RenegotiateDialog charge={renegotiating} onClose={() => setRenegotiating(null)} />
    </Card>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: "danger" | "neutral" }) {
  return (
    <div className={`rounded-lg border p-3 ${tone === "danger" ? "border-red-500/30 bg-red-500/5" : ""}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${tone === "danger" ? "text-red-700 dark:text-red-300" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function StatLink({ label, count, status, icon }: { label: string; count: number; status: string; icon: React.ReactNode }) {
  return (
    <Link
      to="/financeiro/receber"
      search={{ status }}
      className="rounded-lg border p-3 transition-colors hover:bg-muted/50"
    >
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon} {label}
      </p>
      <p className="text-xl font-semibold tabular-nums">{count}</p>
      <p className="text-xs text-muted-foreground">{count ? "Abrir" : "Nada pendente"}</p>
    </Link>
  );
}
