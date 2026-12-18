-- Lote 17 · Marca da agência configurável.
-- Uma linha só (id = 1). Os valores padrão são exatamente a marca RSM de hoje,
-- então nada muda visualmente ao aplicar.

CREATE TABLE IF NOT EXISTS public.agency_brand (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  agency_name text NOT NULL DEFAULT 'RSM Marketing',
  -- Sem arquivo enviado, o app usa os logos RSM que já estão no site.
  logo_light_url text,          -- logo para fundo claro
  logo_dark_url text,           -- logo para fundo escuro (versão branca)
  favicon_url text,
  color_base text NOT NULL DEFAULT '#42145D' CHECK (color_base ~ '^#[0-9A-Fa-f]{6}$'),
  color_accent text NOT NULL DEFAULT '#9100E6' CHECK (color_accent ~ '^#[0-9A-Fa-f]{6}$'),
  font_family text NOT NULL DEFAULT 'Poppins',
  email_signature text,
  whatsapp_support text,
  email_from_name text NOT NULL DEFAULT 'RSM Marketing',
  email_from_address text NOT NULL DEFAULT 'contato@rsmmarketing.com.br',
  email_reply_to text DEFAULT 'rafaellysocialmedia@gmail.com',
  portal_domain text DEFAULT 'portal.rsmmarketing.com.br',
  -- Só liga depois que o domínio estiver configurado no Cloudflare.
  portal_domain_active boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

INSERT INTO public.agency_brand (id) VALUES (1) ON CONFLICT DO NOTHING;

ALTER TABLE public.agency_brand ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agency_brand FROM anon;
GRANT SELECT, UPDATE ON public.agency_brand TO authenticated;
GRANT ALL ON public.agency_brand TO service_role;

DROP POLICY IF EXISTS agency_brand_admin_select ON public.agency_brand;
CREATE POLICY agency_brand_admin_select ON public.agency_brand
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'administrator'));
DROP POLICY IF EXISTS agency_brand_admin_update ON public.agency_brand;
CREATE POLICY agency_brand_admin_update ON public.agency_brand
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator'));

CREATE OR REPLACE FUNCTION public.touch_agency_brand()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_agency_brand_touch ON public.agency_brand;
CREATE TRIGGER trg_agency_brand_touch BEFORE UPDATE ON public.agency_brand
FOR EACH ROW EXECUTE FUNCTION public.touch_agency_brand();

-- O que as páginas públicas (login, aprovação, relatório, pagamento) e o portal
-- precisam ler. Sem e-mail de resposta nem remetente.
CREATE OR REPLACE FUNCTION public.public_brand()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'agency_name', b.agency_name,
    'logo_light_url', b.logo_light_url,
    'logo_dark_url', b.logo_dark_url,
    'favicon_url', b.favicon_url,
    'color_base', b.color_base,
    'color_accent', b.color_accent,
    'font_family', b.font_family,
    'email_signature', b.email_signature,
    'whatsapp_support', b.whatsapp_support,
    'portal_domain', b.portal_domain,
    'portal_domain_active', b.portal_domain_active
  )
  FROM public.agency_brand b WHERE b.id = 1;
$$;
REVOKE ALL ON FUNCTION public.public_brand() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_brand() TO anon, authenticated, service_role;

-- Arquivos da marca (logos e ícone): leitura pública, envio só por admin.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('agency-brand', 'agency-brand', true, 2097152,
        ARRAY['image/png','image/jpeg','image/svg+xml','image/webp','image/x-icon','image/vnd.microsoft.icon'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS agency_brand_files_read ON storage.objects;
CREATE POLICY agency_brand_files_read ON storage.objects
  FOR SELECT TO anon, authenticated USING (bucket_id = 'agency-brand');
DROP POLICY IF EXISTS agency_brand_files_insert ON storage.objects;
CREATE POLICY agency_brand_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'agency-brand' AND public.has_role(auth.uid(), 'administrator'));
DROP POLICY IF EXISTS agency_brand_files_update ON storage.objects;
CREATE POLICY agency_brand_files_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'agency-brand' AND public.has_role(auth.uid(), 'administrator'));
DROP POLICY IF EXISTS agency_brand_files_delete ON storage.objects;
CREATE POLICY agency_brand_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'agency-brand' AND public.has_role(auth.uid(), 'administrator'));
