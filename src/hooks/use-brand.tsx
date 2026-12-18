import { useEffect, useLayoutEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_BRAND,
  DEFAULT_FAVICON,
  fontStack,
  googleFontHref,
  normalizeBrand,
  type Brand,
} from "@/lib/brand";

const CACHE_KEY = "rsm:brand";

/** Marca pública da agência (sem remetente e resposta dos e-mails). */
export function useBrand(): Brand {
  const { data } = useQuery({
    queryKey: ["public-brand"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_brand");
      // Antes da migração (ou sem rede) fica a marca RSM de sempre.
      if (error || !data) return DEFAULT_BRAND;
      const brand = normalizeBrand(data as Partial<Brand>);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(brand));
      } catch {
        /* navegador sem armazenamento */
      }
      return brand;
    },
  });
  return data ?? DEFAULT_BRAND;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Carrega a fonte da marca do Google Fonts (Poppins já vem carregada). */
export function useBrandFont(font: string) {
  useEffect(() => {
    if (typeof document === "undefined" || !font || font === "Poppins") return;
    const id = `brand-font-${font.replace(/\W+/g, "-")}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = googleFontHref(font);
    document.head.appendChild(link);
  }, [font]);
}

/**
 * Aplica a marca na página inteira enquanto o componente estiver na tela: cores
 * do tema, fonte e ícone da aba. Usado nas telas do cliente (login, portal,
 * aprovação, relatório, pagamento). O app da equipe não usa.
 */
export function BrandTheme({ brand }: { brand?: Brand }) {
  const fromHook = useBrand();
  const b = brand ?? fromHook;
  useBrandFont(b.font_family);

  useIsoLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--brand-base", b.color_base);
    root.style.setProperty("--brand-accent-base", b.color_accent);
    root.style.setProperty("--font-sans", fontStack(b.font_family));
    return () => {
      root.style.removeProperty("--brand-base");
      root.style.removeProperty("--brand-accent-base");
      root.style.removeProperty("--font-sans");
    };
  }, [b.color_base, b.color_accent, b.font_family]);

  useEffect(() => {
    if (!b.favicon_url) return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    const previous = links.map((l) => [l, l.href, l.type] as const);
    links.forEach((l) => {
      l.href = b.favicon_url!;
      l.removeAttribute("type");
    });
    return () => {
      previous.forEach(([l, href, type]) => {
        l.href = href || DEFAULT_FAVICON;
        if (type) l.type = type;
      });
    };
  }, [b.favicon_url]);

  return null;
}
