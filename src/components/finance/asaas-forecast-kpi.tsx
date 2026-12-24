import { useQuery } from "@tanstack/react-query";
import { Landmark } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/finance";
import type { FinanceCharge } from "@/lib/finance-core";
import type { MonthKey } from "@/lib/finance-dashboard";
import { Card, CardContent } from "@/components/ui/card";

type PixRule = {
  fixed: number | null;
  percentage: number | null;
  min: number | null;
  max: number | null;
  freePerMonth: number;
  usedThisMonth: number;
  promoUntil: string | null;
};

/** Taxa do Asaas para um recebimento por Pix, pela regra da conta. */
export function pixFee(amount: number, r: PixRule) {
  if (r.fixed != null) return r.fixed;
  if (r.percentage == null) return 0;
  let fee = (amount * r.percentage) / 100;
  if (r.min != null) fee = Math.max(fee, r.min);
  if (r.max != null) fee = Math.min(fee, r.max);
  return Math.round(fee * 100) / 100;
}

function useAsaasPixRule(enabled: boolean) {
  return useQuery({
    queryKey: ["asaas", "pix-fees"],
    enabled,
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/billing/asaas/fees", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { configured: boolean; pix?: PixRule; error?: string };
    },
  });
}

/**
 * Previsto do mês já com a taxa do Asaas, supondo que todas as cobranças do Asaas
 * sejam pagas por Pix. As primeiras cobranças do mês entram como grátis enquanto
 * houver cota de Pix sem taxa na conta.
 */
export function AsaasForecastKpi({ month, charges, enabled }: { month: MonthKey; charges: FinanceCharge[]; enabled: boolean }) {
  const { data, isLoading } = useAsaasPixRule(enabled);
  if (!enabled || isLoading || !data?.configured || !data.pix) return null;
  const rule = data.pix;

  const list = charges
    .filter((c) => c.status !== "cancelled" && c.status !== "negotiation" && c.due_date.slice(0, 7) === month)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (list.length === 0) return null;

  let free = rule.freePerMonth;
  let gross = 0;
  let fees = 0;
  let asaasCount = 0;
  for (const c of list) {
    const value = Number(c.amount);
    gross += value;
    // Pagas fora do Asaas não têm taxa; as em aberto vão para o Asaas quando ele estiver ligado.
    if (c.gateway !== "asaas" && c.status === "paid") continue;
    asaasCount += 1;
    if (free > 0) {
      free -= 1;
      continue;
    }
    fees += pixFee(value, rule);
  }
  const net = gross - fees;
  const ruleText =
    rule.fixed != null
      ? `${brl(rule.fixed)} por Pix`
      : rule.percentage != null
        ? `${String(rule.percentage).replace(".", ",")}% por Pix${rule.min != null ? ` (mín. ${brl(rule.min)})` : ""}`
        : "sem taxa de Pix";
  const freeText = rule.freePerMonth > 0 ? ` · ${rule.freePerMonth} Pix grátis no mês` : "";

  return (
    <Card className="border-primary/30">
      <CardContent className="space-y-1.5 p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Landmark className="size-4 text-primary" aria-hidden />
          Previsto líquido (Asaas, via Pix)
        </div>
        <p className="text-2xl font-semibold tabular-nums">{brl(net)}</p>
        <p className="text-xs text-muted-foreground">
          {brl(gross)} em cobranças do mês − {brl(fees)} de taxas estimadas
          {asaasCount < list.length ? ` · ${list.length - asaasCount} já paga${list.length - asaasCount === 1 ? "" : "s"} fora do Asaas, sem taxa` : ""}
        </p>
        <p className="text-[11px] text-muted-foreground/80">
          Taxa da sua conta: {ruleText}
          {freeText}. Supõe que todos paguem por Pix; no cartão a taxa é maior.
        </p>
      </CardContent>
    </Card>
  );
}
