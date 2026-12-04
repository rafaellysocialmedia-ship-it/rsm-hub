import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, Lock, Pencil } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useClientHours } from "@/hooks/use-time";
import { useProfitReport } from "@/hooks/use-profit";
import { activityLabel, fmtHours, fmtMinutes, todayFortaleza } from "@/lib/time-tracking";
import { brl, pct } from "@/lib/profit";
import { HoursBar } from "@/components/time/hours-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Ficha do cliente: horas usadas × previstas no mês (equipe vê) e,
 * só para administrador, a margem do mês.
 */
export function ClientHoursCard({
  clientId,
  internal,
  plannedOverride,
}: {
  clientId: string;
  internal: boolean;
  plannedOverride: number | null;
}) {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("administrator");
  const month = todayFortaleza().slice(0, 7);
  const hours = useClientHours(clientId);
  const profit = useProfitReport(month, 1, isAdmin && !internal);
  const row = profit.data?.clients.find((c) => c.client_id === clientId);
  const threshold = profit.data?.margin_alert_pct ?? 30;
  const h = hours.data;
  const top = Object.entries(h?.by_activity ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-4 w-4 text-primary" /> Horas do mês
        </CardTitle>
        {isAdmin && <PlannedEditor clientId={clientId} value={plannedOverride} />}
      </CardHeader>
      <CardContent className={cn("grid gap-4", isAdmin && !internal && "md:grid-cols-2")}>
        <div className="space-y-2">
          <HoursBar used={h?.used_hours ?? 0} planned={h?.planned_hours ?? null} />
          {top.length > 0 ? (
            <p className="text-xs text-muted-foreground">{top.map(([a, v]) => `${activityLabel(a)} ${fmtMinutes(v * 60)}`).join(" · ")}</p>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma hora lançada neste mês.</p>
          )}
        </div>
        {isAdmin && !internal && (
          <div className="rounded-lg border p-3">
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="h-3 w-3" /> Margem do mês (só administrador)
            </p>
            <p
              className={cn(
                "text-2xl font-semibold tabular-nums",
                row?.margin != null && row.margin < threshold && "text-red-600",
              )}
            >
              {row ? (row.margin == null ? "sem receita" : pct(row.margin)) : "—"}
            </p>
            <p className="text-xs text-muted-foreground">
              {row ? `Lucro ${brl(row.profit)} de ${brl(row.revenue)} recebidos` : "Sem dados no mês"} ·{" "}
              <Link to="/financeiro/lucro" className="underline">
                ver conta
              </Link>
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PlannedEditor({ clientId, value }: { clientId: string; value: number | null }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value?.toString() ?? "");
  useEffect(() => setV(value?.toString() ?? ""), [value]);
  const save = useMutation({
    mutationFn: async () => {
      const n = v.trim() === "" ? null : Number(v.replace(",", "."));
      if (n != null && (!Number.isFinite(n) || n < 0)) throw new Error("Horas inválidas");
      const { error } = await supabase.from("clients").update({ planned_hours_month: n }).eq("id", clientId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditing(false);
      void qc.invalidateQueries({ queryKey: ["client-hours"] });
      void qc.invalidateQueries({ queryKey: ["profit-report"] });
      void qc.invalidateQueries({ queryKey: ["client", clientId] });
      toast.success("Horas previstas salvas");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!editing)
    return (
      <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setEditing(true)}>
        <Pencil className="h-3 w-3" /> {value != null ? `Previstas: ${fmtHours(value)}` : "Horas previstas: do plano"}
      </Button>
    );
  return (
    <div className="flex items-center gap-1">
      <Input
        className="h-7 w-20 text-xs"
        placeholder="do plano"
        inputMode="decimal"
        value={v}
        onChange={(e) => setV(e.target.value)}
        aria-label="Horas previstas por mês deste cliente"
      />
      <Button size="sm" className="h-7 text-xs" disabled={save.isPending} onClick={() => save.mutate()}>
        Salvar
      </Button>
    </div>
  );
}
