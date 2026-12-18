-- Lote 18 · Painel de Meta Ads (só leitura).
-- Só cria coisas novas: tabelas, funções, regras e a rotina diária.

-- 1. Conexão da agência com a Meta (token cifrado no servidor; nunca vai ao navegador).
CREATE TABLE IF NOT EXISTS rsm_private.meta_ads_connection (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  token_enc text NOT NULL,
  fb_user_id text,
  fb_user_name text,
  expires_at timestamptz,
  connected_by uuid,
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_sync_at timestamptz,
  last_error text
);
CREATE TABLE IF NOT EXISTS rsm_private.meta_oauth_states (
  state text PRIMARY KEY,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO rsm_private.app_settings(key, value)
VALUES ('meta_ads_sync_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (key) DO NOTHING;

-- 2. Conta de anúncios de cada cliente e números por campanha e dia.
CREATE TABLE IF NOT EXISTS public.client_ad_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  ad_account_id text NOT NULL UNIQUE CHECK (ad_account_id ~ '^act_[0-9]+$'),
  name text,
  currency text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_ad_accounts_client_idx ON public.client_ad_accounts(client_id);

CREATE TABLE IF NOT EXISTS public.meta_ads_daily (
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  ad_account_id text NOT NULL,
  campaign_id text NOT NULL,
  campaign_name text,
  campaign_status text,
  date date NOT NULL,
  spend numeric(12,2) NOT NULL DEFAULT 0,
  reach integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  leads integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ad_account_id, campaign_id, date)
);
CREATE INDEX IF NOT EXISTS meta_ads_daily_client_date_idx ON public.meta_ads_daily(client_id, date);

ALTER TABLE public.client_ad_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_ads_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_ad_accounts, public.meta_ads_daily FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_ad_accounts TO authenticated;
GRANT SELECT ON public.meta_ads_daily TO authenticated;
GRANT ALL ON public.client_ad_accounts, public.meta_ads_daily TO service_role;

-- Só a equipe com acesso ao Tráfego e ao cliente (regras do Lote 16); clientes não veem.
CREATE OR REPLACE FUNCTION rsm_private.meta_ads_can(_cid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
     AND (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
     AND public.rsm_gate('trafego', _cid, _need);
$$;
REVOKE ALL ON FUNCTION rsm_private.meta_ads_can(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rsm_private.meta_ads_can(uuid, integer) TO authenticated;

DROP POLICY IF EXISTS meta_accounts_select ON public.client_ad_accounts;
CREATE POLICY meta_accounts_select ON public.client_ad_accounts FOR SELECT TO authenticated
  USING (rsm_private.meta_ads_can(client_id, 1));
DROP POLICY IF EXISTS meta_accounts_insert ON public.client_ad_accounts;
CREATE POLICY meta_accounts_insert ON public.client_ad_accounts FOR INSERT TO authenticated
  WITH CHECK (rsm_private.meta_ads_can(client_id, 2));
DROP POLICY IF EXISTS meta_accounts_update ON public.client_ad_accounts;
CREATE POLICY meta_accounts_update ON public.client_ad_accounts FOR UPDATE TO authenticated
  USING (rsm_private.meta_ads_can(client_id, 2)) WITH CHECK (rsm_private.meta_ads_can(client_id, 2));
DROP POLICY IF EXISTS meta_accounts_delete ON public.client_ad_accounts;
CREATE POLICY meta_accounts_delete ON public.client_ad_accounts FOR DELETE TO authenticated
  USING (rsm_private.meta_ads_can(client_id, 2));
DROP POLICY IF EXISTS meta_daily_select ON public.meta_ads_daily;
CREATE POLICY meta_daily_select ON public.meta_ads_daily FOR SELECT TO authenticated
  USING (rsm_private.meta_ads_can(client_id, 1));

-- 3. Situação da conexão (sem token).
CREATE OR REPLACE FUNCTION public.meta_ads_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE c rsm_private.meta_ads_connection;
BEGIN
  IF NOT (public.has_role(auth.uid(),'administrator')
          OR (public.has_role(auth.uid(),'team')
              AND (NOT public.rsm_is_limited_staff() OR rsm_private.area_level_of(auth.uid(),'trafego') >= 1))) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO c FROM rsm_private.meta_ads_connection WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('connected', false); END IF;
  RETURN jsonb_build_object('connected', true, 'user_name', c.fb_user_name, 'expires_at', c.expires_at,
    'connected_at', c.connected_at, 'last_sync_at', c.last_sync_at, 'last_error', c.last_error);
END $$;
REVOKE ALL ON FUNCTION public.meta_ads_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meta_ads_status() TO authenticated;

-- 4. Conectar: só administrador inicia; o retorno da Meta conclui com o "state" de uso único.
CREATE OR REPLACE FUNCTION public.meta_begin_connect()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE st text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN
    RAISE EXCEPTION 'Só administrador conecta a Meta' USING ERRCODE = '42501';
  END IF;
  DELETE FROM rsm_private.meta_oauth_states WHERE created_at < now() - interval '1 hour';
  INSERT INTO rsm_private.meta_oauth_states(state, created_by) VALUES (st, auth.uid());
  RETURN st;
END $$;
REVOKE ALL ON FUNCTION public.meta_begin_connect() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meta_begin_connect() TO authenticated;

CREATE OR REPLACE FUNCTION public.meta_complete_connect(_state text, _token_enc text, _user_id text, _user_name text, _expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE who uuid;
BEGIN
  DELETE FROM rsm_private.meta_oauth_states
   WHERE state = _state AND created_at > now() - interval '1 hour'
  RETURNING created_by INTO who;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO rsm_private.meta_ads_connection(id, token_enc, fb_user_id, fb_user_name, expires_at, connected_by, connected_at, last_error)
  VALUES (1, _token_enc, _user_id, _user_name, _expires_at, who, now(), NULL)
  ON CONFLICT (id) DO UPDATE SET token_enc = EXCLUDED.token_enc, fb_user_id = EXCLUDED.fb_user_id,
    fb_user_name = EXCLUDED.fb_user_name, expires_at = EXCLUDED.expires_at, connected_by = EXCLUDED.connected_by,
    connected_at = now(), last_error = NULL;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.meta_complete_connect(text, text, text, text, timestamptz) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.meta_complete_connect(text, text, text, text, timestamptz) TO anon, service_role;

-- 5. Só o servidor (chave de serviço) lê o token cifrado.
CREATE OR REPLACE FUNCTION public.meta_ads_token_enc()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT token_enc FROM rsm_private.meta_ads_connection WHERE id = 1;
$$;
REVOKE ALL ON FUNCTION public.meta_ads_token_enc() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meta_ads_token_enc() TO service_role;

CREATE OR REPLACE FUNCTION public.meta_ads_check_key(_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT _key IS NOT NULL AND _key = (SELECT value FROM rsm_private.app_settings WHERE key = 'meta_ads_sync_key');
$$;
REVOKE ALL ON FUNCTION public.meta_ads_check_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meta_ads_check_key(text) TO service_role;

-- 6. Gravar a rodada (servidor) e avisar a administração.
CREATE OR REPLACE FUNCTION public.meta_ads_save(_rows jsonb, _error text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer := 0; a record; admin uuid; today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF _rows IS NOT NULL AND jsonb_typeof(_rows) = 'array' THEN
    INSERT INTO public.meta_ads_daily AS d (client_id, ad_account_id, campaign_id, campaign_name, campaign_status, date, spend, reach, impressions, clicks, leads, updated_at)
    SELECT acc.client_id, r->>'ad_account_id', r->>'campaign_id', r->>'campaign_name', r->>'campaign_status', (r->>'date')::date,
           coalesce((r->>'spend')::numeric, 0), coalesce((r->>'reach')::int, 0), coalesce((r->>'impressions')::int, 0),
           coalesce((r->>'clicks')::int, 0), coalesce((r->>'leads')::int, 0), now()
      FROM jsonb_array_elements(_rows) r
      JOIN public.client_ad_accounts acc ON acc.ad_account_id = r->>'ad_account_id' AND acc.active
    ON CONFLICT (ad_account_id, campaign_id, date) DO UPDATE SET
      client_id = EXCLUDED.client_id, campaign_name = EXCLUDED.campaign_name, campaign_status = EXCLUDED.campaign_status,
      spend = EXCLUDED.spend, reach = EXCLUDED.reach, impressions = EXCLUDED.impressions,
      clicks = EXCLUDED.clicks, leads = EXCLUDED.leads, updated_at = now();
    GET DIAGNOSTICS n = ROW_COUNT;
  END IF;
  UPDATE rsm_private.meta_ads_connection SET last_sync_at = now(), last_error = _error WHERE id = 1;

  -- Alertas (uma vez por campanha por dia, para cada administrador):
  -- a) custo por lead dos últimos 3 dias 30% acima da média dos 30 dias anteriores;
  -- b) campanha ativa gastando há 3 dias sem nenhum lead.
  FOR a IN
    WITH base AS (
      SELECT client_id, campaign_id, max(campaign_name) AS name, max(campaign_status) AS status,
        sum(spend) FILTER (WHERE date > today - 4 AND date < today) AS s3,
        sum(leads) FILTER (WHERE date > today - 4 AND date < today) AS l3,
        count(*) FILTER (WHERE date > today - 4 AND date < today AND spend > 0) AS days3,
        sum(spend) FILTER (WHERE date >= today - 33 AND date <= today - 4) AS s30,
        sum(leads) FILTER (WHERE date >= today - 33 AND date <= today - 4) AS l30
      FROM public.meta_ads_daily WHERE date >= today - 33 GROUP BY client_id, campaign_id
    )
    SELECT b.*, c.name AS client_name,
      CASE
        WHEN b.l3 > 0 AND b.l30 > 0 AND (b.s3 / b.l3) > 1.3 * (b.s30 / b.l30) THEN 'cpl'
        WHEN upper(coalesce(b.status,'')) = 'ACTIVE' AND b.days3 >= 3 AND coalesce(b.l3,0) = 0 THEN 'sem_resultado'
      END AS kind
    FROM base b JOIN public.clients c ON c.id = b.client_id
  LOOP
    CONTINUE WHEN a.kind IS NULL;
    FOR admin IN SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'administrator' LOOP
      IF NOT EXISTS (SELECT 1 FROM public.notifications nn WHERE nn.user_id = admin
          AND nn.link = '/trafego?campanha=' || a.campaign_id AND nn.created_at >= today) THEN
        INSERT INTO public.notifications(user_id, title, body, link) VALUES (admin,
          CASE a.kind WHEN 'cpl' THEN 'Custo por lead subiu: ' || a.client_name ELSE 'Campanha sem resultado: ' || a.client_name END,
          CASE a.kind
            WHEN 'cpl' THEN '"' || coalesce(a.name, a.campaign_id) || '": R$ ' || to_char(a.s3 / a.l3, 'FM999G990D00') ||
              ' por lead nos últimos 3 dias, contra R$ ' || to_char(a.s30 / a.l30, 'FM999G990D00') || ' na média de 30 dias.'
            ELSE '"' || coalesce(a.name, a.campaign_id) || '" está ativa e gastou R$ ' || to_char(a.s3, 'FM999G990D00') ||
              ' em 3 dias sem nenhum lead.'
          END,
          '/trafego?campanha=' || a.campaign_id);
      END IF;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.meta_ads_save(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meta_ads_save(jsonb, text) TO service_role;

-- 7. Rotina diária (6h10 em Fortaleza = 9h10 UTC): o banco chama o app, que busca na Meta.
CREATE OR REPLACE FUNCTION rsm_private.meta_ads_cron()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE url text; k text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rsm_private.meta_ads_connection WHERE id = 1) THEN RETURN; END IF;
  SELECT value INTO url FROM rsm_private.app_settings WHERE key = 'ig_app_url';
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'meta_ads_sync_key';
  PERFORM net.http_post(url := coalesce(url, 'https://app.rsmmarketing.com.br') || '/api/meta-ads/sync',
    body := jsonb_build_object('key', k), headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 60000);
END $$;
REVOKE ALL ON FUNCTION rsm_private.meta_ads_cron() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN PERFORM cron.unschedule('rsm-meta-ads-daily'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-meta-ads-daily', '10 9 * * *', 'SELECT rsm_private.meta_ads_cron()');

-- 8. Relatório mensal (Lote 12): números de anúncios do mês pelo token do link público.
CREATE OR REPLACE FUNCTION public.meta_ads_month(_client_id uuid, _month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  IF NOT rsm_private.meta_ads_can(_client_id, 1) THEN RETURN NULL; END IF;
  SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object(
    'spend', sum(spend), 'reach', sum(reach), 'impressions', sum(impressions), 'clicks', sum(clicks), 'leads', sum(leads),
    'campaigns', count(DISTINCT campaign_id)) END
  INTO r FROM public.meta_ads_daily
  WHERE client_id = _client_id AND date >= date_trunc('month', _month)::date
    AND date < (date_trunc('month', _month) + interval '1 month')::date;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.meta_ads_month(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meta_ads_month(uuid, date) TO authenticated;

-- Mesmo resumo no link público do relatório (sem login): só com link válido, relatório já
-- revisado ou enviado e a seção "Tráfego pago" não escondida.
CREATE OR REPLACE FUNCTION public.meta_ads_report_public(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE rep public.client_reports; r jsonb;
BEGIN
  SELECT cr.* INTO rep FROM rsm_private.client_report_links l
    JOIN public.client_reports cr ON cr.id = l.report_id
   WHERE l.token = _token AND l.expires_at > now() AND cr.status <> 'draft';
  IF NOT FOUND OR 'traffic' = ANY(coalesce(rep.hidden_sections, '{}')) THEN RETURN NULL; END IF;
  SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object(
    'spend', sum(spend), 'reach', sum(reach), 'impressions', sum(impressions), 'clicks', sum(clicks), 'leads', sum(leads),
    'campaigns', count(DISTINCT campaign_id)) END
  INTO r FROM public.meta_ads_daily
  WHERE client_id = rep.client_id AND date >= date_trunc('month', rep.report_month)::date
    AND date < (date_trunc('month', rep.report_month) + interval '1 month')::date;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.meta_ads_report_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meta_ads_report_public(text) TO anon, authenticated;
