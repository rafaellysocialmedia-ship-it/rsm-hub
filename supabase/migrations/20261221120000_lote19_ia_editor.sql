-- Lote 19 · IA no editor.
-- Só cria coisas novas: configuração de custo/limite, registro de uso e funções.

-- 1. Configuração (só administrador vê e muda).
CREATE TABLE IF NOT EXISTS public.ai_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monthly_limit_brl numeric(10,2) NOT NULL DEFAULT 100 CHECK (monthly_limit_brl >= 0),
  price_input_usd_mtok numeric(10,4) NOT NULL DEFAULT 0.40,
  price_output_usd_mtok numeric(10,4) NOT NULL DEFAULT 1.60,
  usd_brl numeric(6,2) NOT NULL DEFAULT 5.50 CHECK (usd_brl > 0),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ai_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_settings FROM anon;
GRANT SELECT, UPDATE ON public.ai_settings TO authenticated;
GRANT ALL ON public.ai_settings TO service_role;
DROP POLICY IF EXISTS ai_settings_admin_select ON public.ai_settings;
CREATE POLICY ai_settings_admin_select ON public.ai_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'));
DROP POLICY IF EXISTS ai_settings_admin_update ON public.ai_settings;
CREATE POLICY ai_settings_admin_update ON public.ai_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

-- 2. Registro de cada uso (só administrador lê; grava pela função).
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid DEFAULT auth.uid(),
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  kind text NOT NULL,
  model text,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_brl numeric(12,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_usage_created_idx ON public.ai_usage(created_at);
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM anon;
GRANT SELECT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;
DROP POLICY IF EXISTS ai_usage_admin_select ON public.ai_usage;
CREATE POLICY ai_usage_admin_select ON public.ai_usage FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'));

-- Gasto do mês corrente (fuso de Fortaleza).
CREATE OR REPLACE FUNCTION rsm_private.ai_spent_month()
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(sum(cost_brl), 0) FROM public.ai_usage
   WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') AT TIME ZONE 'America/Fortaleza');
$$;
REVOKE ALL ON FUNCTION rsm_private.ai_spent_month() FROM PUBLIC, anon, authenticated;

-- 3. Antes de chamar a IA: confere permissão e limite do mês.
--    Equipe precisa de acesso de edição a Conteúdo (posts) ou Resultados (relatório) naquele cliente.
CREATE OR REPLACE FUNCTION public.ai_check(_kind text, _client_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.ai_settings; spent numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Sem permissão para usar a IA.');
  END IF;
  IF _client_id IS NULL AND public.rsm_is_limited_staff() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Escolha o cliente.');
  END IF;
  IF _client_id IS NOT NULL AND NOT public.rsm_gate(
       CASE WHEN _kind = 'report' THEN 'resultados|conteudo' ELSE 'conteudo' END, _client_id, 2) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'Sem permissão para este cliente.');
  END IF;
  SELECT * INTO s FROM public.ai_settings WHERE id = 1;
  spent := rsm_private.ai_spent_month();
  IF s.monthly_limit_brl IS NOT NULL AND spent >= s.monthly_limit_brl THEN
    RETURN jsonb_build_object('ok', false, 'reason',
      'O limite mensal da IA foi atingido. A administração pode aumentar em Configurações › IA.');
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.ai_check(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_check(text, uuid) TO authenticated;

-- 4. Depois da resposta: grava os tokens e o custo estimado.
CREATE OR REPLACE FUNCTION public.ai_record(_kind text, _client_id uuid, _model text, _input integer, _output integer)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.ai_settings; c numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')) THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.ai_settings WHERE id = 1;
  c := ((greatest(_input,0) * s.price_input_usd_mtok + greatest(_output,0) * s.price_output_usd_mtok) / 1000000.0) * s.usd_brl;
  INSERT INTO public.ai_usage(user_id, client_id, kind, model, input_tokens, output_tokens, cost_brl)
  VALUES (auth.uid(), _client_id, left(_kind, 40), left(_model, 80), greatest(_input,0), greatest(_output,0), c);
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.ai_record(text, uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_record(text, uuid, text, integer, integer) TO authenticated;

-- 5. Resumo para Configurações › IA (só administrador).
CREATE OR REPLACE FUNCTION public.ai_month_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.ai_settings; spent numeric; uses integer; d integer; dim integer; r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN RETURN NULL; END IF;
  SELECT * INTO s FROM public.ai_settings WHERE id = 1;
  spent := rsm_private.ai_spent_month();
  SELECT count(*) INTO uses FROM public.ai_usage
   WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') AT TIME ZONE 'America/Fortaleza');
  d := extract(day FROM now() AT TIME ZONE 'America/Fortaleza');
  dim := extract(day FROM (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') + interval '1 month - 1 day'));
  SELECT coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) INTO r FROM (
    SELECT kind, count(*) n FROM public.ai_usage
     WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') AT TIME ZONE 'America/Fortaleza')
     GROUP BY kind) k;
  RETURN jsonb_build_object('spent_brl', round(spent, 2), 'uses', uses,
    'estimate_brl', round(CASE WHEN d > 0 THEN spent / d * dim ELSE spent END, 2),
    'limit_brl', s.monthly_limit_brl, 'by_kind', r,
    'price_input_usd_mtok', s.price_input_usd_mtok, 'price_output_usd_mtok', s.price_output_usd_mtok, 'usd_brl', s.usd_brl);
END $$;
REVOKE ALL ON FUNCTION public.ai_month_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_month_summary() TO authenticated;
