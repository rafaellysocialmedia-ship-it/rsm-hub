import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeHandle, type MediaMeta } from "@/lib/instagram";

export type IgIdentity = { name: string; handle: string | null; logo: string | null };

/**
 * Foto e @ do cliente, da ficha: logo do cadastro e a conta "Instagram" em
 * Acessos. Sem permissão ou sem cadastro, a prévia usa as iniciais e o nome.
 */
export function useInstagramIdentity(clientId: string | null | undefined, fallbackName?: string) {
  const q = useQuery({
    queryKey: ["ig-identity", clientId],
    enabled: !!clientId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<IgIdentity> => {
      const [client, account] = await Promise.all([
        supabase.from("clients").select("name,trade_name,logo_url").eq("id", clientId!).maybeSingle(),
        supabase
          .from("client_accounts")
          .select("identifier")
          .eq("client_id", clientId!)
          .ilike("platform", "%instagram%")
          .limit(1),
      ]);
      const name = client.data?.trade_name || client.data?.name || fallbackName || "Cliente";
      return {
        name,
        logo: client.data?.logo_url ?? null,
        // Clientes não leem Acessos: sem @, a prévia mostra o nome.
        handle: account.error ? null : normalizeHandle(account.data?.[0]?.identifier),
      };
    },
  });
  return (
    q.data ?? { name: fallbackName || "Cliente", handle: null, logo: null }
  );
}

/** Lê largura, altura e duração das mídias (para o corte real e os avisos). */
export function useMediaMeta(items: { url: string | null; video: boolean }[]) {
  const key = items.map((i) => `${i.video ? "v" : "i"}:${i.url ?? ""}`).join("|");
  const [meta, setMeta] = useState<Record<string, MediaMeta>>({});
  useEffect(() => {
    let active = true;
    items.forEach((item) => {
      if (!item.url || meta[item.url]) return;
      const url = item.url;
      const done = (m: Partial<MediaMeta>) => {
        if (active) setMeta((prev) => ({ ...prev, [url]: { url, video: item.video, ...m } }));
      };
      if (item.video) {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.muted = true;
        v.onloadedmetadata = () =>
          done({ width: v.videoWidth, height: v.videoHeight, duration: v.duration });
        v.onerror = () => done({ failed: true });
        v.src = url;
      } else {
        const img = new Image();
        img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => done({ failed: true });
        img.src = url;
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return items.map((i) => (i.url ? meta[i.url] : undefined) ?? { url: i.url ?? "", video: i.video });
}
