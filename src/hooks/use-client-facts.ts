import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useFinanceAccess } from "@/hooks/use-finance";
import { useProfitReport } from "@/hooks/use-profit";
import { todayFortalezaISO } from "@/lib/client-lifecycle";

export type ClientMonthFacts = {
  delivered: number;
  planned: number;
  nextCharge: string | null;
  monthCharge: { status: "paid" | "open" | "overdue" | "negotiation"; amount: number } | null;
};

/** Status que contam como "entregue" no mês: aprovado, para agendar, agendado ou publicado. */
export const DELIVERED_STATUSES = ["approved", "to_schedule", "scheduled", "published"] as const;

/** Entregas do mês e cobranças de todos os clientes (ou de um), para a lista e a ficha. */
export function useClientMonthFacts(clientId?: string) {
  const { hasRole } = useAuth();
  const staff = hasRole("administrator") || hasRole("team");
  const finance = useFinanceAccess();
  const month = todayFortalezaISO().slice(0, 7);
  return useQuery({
    queryKey: ["client-month-facts", clientId ?? "all", month, finance.canView],
    enabled: staff && !finance.loading,
    staleTime: 60_000,
    queryFn: async () => {
      const start = `${month}-01`;
      const endD = new Date(start + "T12:00:00");
      endD.setMonth(endD.getMonth() + 1);
      const end = endD.toLocaleDateString("en-CA");
      let posts = supabase
        .from("posts")
        .select("client_id,status")
        .gte("scheduled_date", start)
        .lt("scheduled_date", end)
        .not("status", "in", "(archived,rejected)");
      if (clientId) posts = posts.eq("client_id", clientId);
      let charges = finance.canView
        ? supabase
            .from("finance_charges")
            .select("client_id,status,due_date,amount")
            .neq("status", "cancelled")
            .gte("due_date", start)
            .order("due_date")
        : null;
      if (charges && clientId) charges = charges.eq("client_id", clientId);
      const [p, c] = await Promise.all([posts, charges ?? Promise.resolve({ data: [], error: null })]);
      if (p.error) throw p.error;
      if (c.error) throw c.error;
      const map = new Map<string, ClientMonthFacts>();
      const get = (id: string) => {
        if (!map.has(id)) map.set(id, { delivered: 0, planned: 0, nextCharge: null, monthCharge: null });
        return map.get(id)!;
      };
      for (const row of p.data ?? []) {
        if (!row.client_id) continue;
        const f = get(row.client_id);
        f.planned += 1;
        if ((DELIVERED_STATUSES as readonly string[]).includes(row.status)) f.delivered += 1;
      }
      const today = todayFortalezaISO();
      for (const row of (c.data ?? []) as { client_id: string; status: string; due_date: string; amount: number }[]) {
        const f = get(row.client_id);
        const open = row.status === "pending" || row.status === "overdue";
        if (open && !f.nextCharge) f.nextCharge = row.due_date;
        if (row.due_date.slice(0, 7) === month && !f.monthCharge)
          f.monthCharge = {
            status:
              row.status === "paid"
                ? "paid"
                : row.status === "negotiation"
                  ? "negotiation"
                  : row.status === "overdue" || row.due_date < today
                    ? "overdue"
                    : "open",
            amount: Number(row.amount),
          };
      }
      return map;
    },
  });
}

/** Margem do mês por cliente (só administrador). */
export function useClientMargins() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("administrator");
  const month = todayFortalezaISO().slice(0, 7);
  const q = useProfitReport(month, 1, isAdmin);
  const map = new Map<string, number | null>();
  for (const r of q.data?.clients ?? []) if (r.month.slice(0, 7) === month) map.set(r.client_id, r.margin);
  return { isAdmin, map, isLoading: q.isLoading };
}
