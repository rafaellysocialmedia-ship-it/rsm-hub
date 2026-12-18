import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/use-permissions";

export type MetaStatus = {
  connected: boolean;
  user_name?: string | null;
  expires_at?: string | null;
  connected_at?: string | null;
  last_sync_at?: string | null;
  last_error?: string | null;
} | null;

export type MetaDaily = {
  client_id: string;
  ad_account_id: string;
  campaign_id: string;
  campaign_name: string | null;
  campaign_status: string | null;
  date: string;
  spend: number;
  reach: number;
  impressions: number;
  clicks: number;
  leads: number;
};

export type MetaAccount = {
  id: string;
  client_id: string;
  ad_account_id: string;
  name: string | null;
  currency: string | null;
  active: boolean;
};

/** Período escolhido e o anterior de mesmo tamanho (para comparar em cinza). */
export type MetaPeriod = "7" | "30" | "90" | "month" | "last_month";

export function periodRange(p: MetaPeriod, today = new Date()) {
  const d = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const add = (x: Date, days: number) => new Date(x.getFullYear(), x.getMonth(), x.getDate() + days);
  const y = add(today, -1); // os números da Meta chegam até ontem
  if (p === "month" || p === "last_month") {
    const base = p === "month" ? today : new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const start = new Date(base.getFullYear(), base.getMonth(), 1);
    const end = p === "month" ? y : new Date(base.getFullYear(), base.getMonth() + 1, 0);
    const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), 0);
    return { from: d(start), to: d(end), prevFrom: d(prevStart), prevTo: d(prevEnd) };
  }
  const n = Number(p);
  const from = add(y, -(n - 1));
  return { from: d(from), to: d(y), prevFrom: d(add(from, -n)), prevTo: d(add(from, -1)) };
}

export function useMetaAccess() {
  const { level, loading } = usePermissions();
  return { canView: !loading && level("trafego") >= 1, canEdit: !loading && level("trafego") >= 2, loading };
}

export function useMetaStatus(enabled = true) {
  return useQuery({
    queryKey: ["meta-ads-status"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("meta_ads_status" as never);
      if (error) return null; // antes da migração: sem painel
      return data as unknown as MetaStatus;
    },
  });
}

export function useMetaAccounts(enabled = true) {
  return useQuery({
    queryKey: ["meta-ad-accounts"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("client_ad_accounts").select("id, client_id, ad_account_id, name, currency, active");
      if (error) return [] as MetaAccount[];
      return (data ?? []) as MetaAccount[];
    },
  });
}

/** Linhas do período atual e do anterior (filtro opcional por cliente). */
export function useMetaDaily(from: string, to: string, clientId?: string, enabled = true) {
  return useQuery({
    queryKey: ["meta-ads-daily", from, to, clientId ?? "all"],
    enabled,
    queryFn: async () => {
      const rows: MetaDaily[] = [];
      for (let page = 0; page < 20; page++) {
        let q = supabase
          .from("meta_ads_daily")
          .select("client_id, ad_account_id, campaign_id, campaign_name, campaign_status, date, spend, reach, impressions, clicks, leads")
          .gte("date", from)
          .lte("date", to)
          .order("date")
          .range(page * 1000, page * 1000 + 999);
        if (clientId) q = q.eq("client_id", clientId);
        const { data, error } = await q;
        if (error) break;
        rows.push(...((data ?? []) as MetaDaily[]));
        if ((data ?? []).length < 1000) break;
      }
      return rows;
    },
  });
}

export type MetaTotals = { spend: number; reach: number; impressions: number; clicks: number; leads: number; cpl: number | null; ctr: number | null };

export function totalsOf(rows: MetaDaily[]): MetaTotals {
  const t = rows.reduce(
    (a, r) => ({
      spend: a.spend + Number(r.spend),
      reach: a.reach + Number(r.reach),
      impressions: a.impressions + Number(r.impressions),
      clicks: a.clicks + Number(r.clicks),
      leads: a.leads + Number(r.leads),
    }),
    { spend: 0, reach: 0, impressions: 0, clicks: 0, leads: 0 },
  );
  return { ...t, cpl: t.leads > 0 ? t.spend / t.leads : null, ctr: t.impressions > 0 ? (t.clicks / t.impressions) * 100 : null };
}
