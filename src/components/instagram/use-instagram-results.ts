import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { IgMetrics } from "./metrics";

export type ImportedTotals = {
  connectedClients: Set<string>;
  reach: number;
  engagement: number;
  views: number;
  followers: number;
  posts: number;
  lastUpdate: string | null;
};

/**
 * Números importados do Instagram para o topo de Resultados e da ficha do cliente.
 * `period` = "AAAA-MM" (mês dos posts) ou vazio para os últimos 90 dias importados.
 */
export function useInstagramResults(clientId: string | null, period: string) {
  return useQuery({
    queryKey: ["instagram-results", clientId ?? "all", period],
    refetchInterval: 5 * 60 * 1000,
    queryFn: async (): Promise<ImportedTotals> => {
      let cq = supabase.from("instagram_connections").select("client_id, followers_count, last_sync_at, status").neq("status", "disconnected");
      if (clientId) cq = cq.eq("client_id", clientId);
      const { data: conns, error } = await cq;
      if (error) throw error;
      const connected = new Set((conns ?? []).map((c) => c.client_id));
      if (!connected.size) return { connectedClients: connected, reach: 0, engagement: 0, views: 0, followers: 0, posts: 0, lastUpdate: null };
      let mq = supabase
        .from("instagram_media")
        .select("client_id, metrics, media_product_type, posted_at")
        .in("client_id", [...connected])
        .neq("media_product_type", "STORY");
      if (period) {
        const [y, m] = period.split("-").map(Number);
        const start = new Date(Date.UTC(y, m - 1, 1, 3));
        const end = new Date(Date.UTC(y, m, 1, 3));
        mq = mq.gte("posted_at", start.toISOString()).lt("posted_at", end.toISOString());
      }
      const { data: media, error: e2 } = await mq.limit(2000);
      if (e2) throw e2;
      const sum = (k: keyof IgMetrics) => (media ?? []).reduce((a, x) => a + (((x.metrics ?? {}) as IgMetrics)[k] ?? 0), 0);
      const engagement = (media ?? []).reduce((a, x) => {
        const m = (x.metrics ?? {}) as IgMetrics;
        return a + (m.total_interactions ?? (m.likes ?? 0) + (m.comments ?? 0) + (m.saved ?? 0) + (m.shares ?? 0));
      }, 0);
      const lastUpdate = (conns ?? []).map((c) => c.last_sync_at).filter(Boolean).sort().pop() ?? null;
      return {
        connectedClients: connected,
        reach: sum("reach"),
        views: sum("views"),
        engagement,
        followers: (conns ?? []).reduce((a, c) => a + (c.followers_count ?? 0), 0),
        posts: media?.length ?? 0,
        lastUpdate,
      };
    },
  });
}
