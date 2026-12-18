/**
 * Marca da agência no servidor (e-mails, links e redirecionamento do portal).
 * Lê com a chave de serviço e guarda por 1 minuto para não consultar o banco a
 * cada e-mail ou página.
 */
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import {
  APP_ORIGIN,
  DEFAULT_BRAND,
  clientOrigin,
  normalizeBrand,
  type Brand,
  type BrandSettings,
} from "@/lib/brand";

const DEFAULT_SETTINGS: BrandSettings = {
  ...DEFAULT_BRAND,
  email_from_name: "RSM Marketing",
  email_from_address: "contato@rsmmarketing.com.br",
  email_reply_to: "rafaellysocialmedia@gmail.com",
};

let cache: { at: number; value: BrandSettings } | null = null;

export async function getBrandSettings(): Promise<BrandSettings> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let value = DEFAULT_SETTINGS;
  if (url && key) {
    try {
      const admin = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data } = await admin.from("agency_brand").select("*").eq("id", 1).maybeSingle();
      if (data) {
        value = {
          ...normalizeBrand(data as Partial<Brand>),
          email_from_name: data.email_from_name?.trim() || DEFAULT_SETTINGS.email_from_name,
          email_from_address: data.email_from_address?.trim() || DEFAULT_SETTINGS.email_from_address,
          email_reply_to: data.email_reply_to?.trim() || null,
        };
      }
    } catch {
      /* sem tabela ainda: marca RSM */
    }
  }
  cache = { at: Date.now(), value };
  return value;
}

/** Limpa o cache (depois de salvar a marca). */
export function forgetBrandCache() {
  cache = null;
}

/** Endereço dos links do cliente: domínio do portal quando ativo, senão o app. */
export function brandClientOrigin(brand: Brand, requestOrigin?: string) {
  return clientOrigin(brand, requestOrigin || process.env.APP_URL || APP_ORIGIN);
}

export function brandFrom(settings: BrandSettings) {
  const name = settings.email_from_name.replace(/[<>"]/g, "").trim();
  return `${name} <${settings.email_from_address}>`;
}

export { emailBrand } from "@/lib/brand";
