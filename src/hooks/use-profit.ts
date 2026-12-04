import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { ProfitReport } from "@/lib/profit";

/** Lucro por cliente e relatório da agência (só administrador; o banco também confere). */
export function useProfitReport(month: string, months = 3, enabled = true) {
  return useQuery({
    queryKey: ["profit-report", month, months],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("profit_report", { _month: month + "-01", _months: months });
      if (error) throw error;
      return data as unknown as ProfitReport;
    },
  });
}

