-- Cobranças pelo Asaas (Pix e cartão) com baixa automática.
-- Cria: configuração da integração, vínculo cliente ↔ cliente no Asaas, vínculo cobrança ↔ cobrança no Asaas,
-- registro dos avisos (webhooks), funções do servidor e a rotina. Nada existente é alterado ou apagado.
-- A integração começa DESLIGADA: só passa a gerar cobranças no Asaas quando a administração ligar.

-- 1. Configuração (só administrador).
CREATE TABLE IF NOT EXISTS public.billing_gateway_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'asaas' CHECK (provider IN ('asaas')),
  enabled boolean NOT NULL DEFAULT false,
  enabled_at timestamptz,
  -- enquanto preenchido, só as cobranças deste cliente vão para o Asaas (fase de teste)
  only_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.billing_gateway_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.billing_gateway_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_gateway_settings FROM anon;
GRANT SELECT ON public.billing_gateway_settings TO authenticated;
GRANT ALL ON public.billing_gateway_settings TO service_role;
DROP POLICY IF EXISTS bgs_select ON public.billing_gateway_settings;
CREATE POLICY bgs_select ON public.billing_gateway_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'));

CREATE OR REPLACE FUNCTION public.set_billing_gateway_enabled(_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN
    RAISE EXCEPTION 'Só administrador liga a integração de cobranças' USING ERRCODE = '42501';
  END IF;
  UPDATE public.billing_gateway_settings
     SET enabled = _enabled,
         enabled_at = CASE WHEN _enabled AND NOT enabled THEN now() WHEN _enabled THEN enabled_at END,
         updated_by = auth.uid(), updated_at = now()
   WHERE id = 1;
END $$;
REVOKE ALL ON FUNCTION public.set_billing_gateway_enabled(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_billing_gateway_enabled(boolean) TO authenticated;

-- 2. Cliente no Asaas (criado na primeira cobrança; avisos do Asaas ao cliente desligados).
CREATE TABLE IF NOT EXISTS public.billing_gateway_customers (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'asaas',
  customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_gateway_customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_gateway_customers FROM anon, authenticated;
GRANT ALL ON public.billing_gateway_customers TO service_role;

-- 3. Cobrança no Asaas.
CREATE TABLE IF NOT EXISTS public.billing_gateway_links (
  charge_id uuid PRIMARY KEY REFERENCES public.finance_charges(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'asaas',
  payment_id text NOT NULL UNIQUE,
  invoice_url text,
  amount numeric(12,2),
  due_date date,
  remote_status text,
  cancelled_remote boolean NOT NULL DEFAULT false,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_gateway_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_gateway_links FROM anon;
GRANT SELECT ON public.billing_gateway_links TO authenticated;
GRANT ALL ON public.billing_gateway_links TO service_role;
DROP POLICY IF EXISTS bgl_select ON public.billing_gateway_links;
CREATE POLICY bgl_select ON public.billing_gateway_links FOR SELECT TO authenticated
  USING (public.can_finance('view'));

-- Erros por cobrança que ainda não foi para o Asaas (ex.: cliente sem CPF/CNPJ).
CREATE TABLE IF NOT EXISTS public.billing_gateway_issues (
  charge_id uuid PRIMARY KEY REFERENCES public.finance_charges(id) ON DELETE CASCADE,
  message text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_gateway_issues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_gateway_issues FROM anon;
GRANT SELECT ON public.billing_gateway_issues TO authenticated;
GRANT ALL ON public.billing_gateway_issues TO service_role;
DROP POLICY IF EXISTS bgi_select ON public.billing_gateway_issues;
CREATE POLICY bgi_select ON public.billing_gateway_issues FOR SELECT TO authenticated
  USING (public.can_finance('view'));

-- 4. Avisos recebidos do Asaas (para não processar duas vezes e para conferência).
CREATE TABLE IF NOT EXISTS public.billing_gateway_events (
  id text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'asaas',
  event text NOT NULL,
  payment_id text,
  charge_id uuid,
  payload jsonb,
  result text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.billing_gateway_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_gateway_events FROM anon;
GRANT SELECT ON public.billing_gateway_events TO authenticated;
GRANT ALL ON public.billing_gateway_events TO service_role;
DROP POLICY IF EXISTS bge_select ON public.billing_gateway_events;
CREATE POLICY bge_select ON public.billing_gateway_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator'));

-- 5. Trabalho da rodada (só o servidor): o que criar, atualizar ou cancelar no Asaas.
CREATE OR REPLACE FUNCTION public.asaas_work(_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.billing_gateway_settings; today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  SELECT * INTO s FROM public.billing_gateway_settings WHERE id = 1;
  IF NOT coalesce(s.enabled, false) THEN RETURN jsonb_build_object('enabled', false); END IF;
  RETURN jsonb_build_object(
    'enabled', true,
    -- cobranças em aberto, liberadas, ainda sem cobrança no Asaas
    'create', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
      SELECT fc.id AS charge_id, fc.amount, fc.due_date, fc.description, fc.competence,
             c.id AS client_id, coalesce(nullif(c.legal_name,''), c.name) AS name, c.cnpj, c.email,
             coalesce(nullif(c.whatsapp,''), c.phone) AS phone, gc.customer_id
        FROM public.finance_charges fc
        JOIN public.clients c ON c.id = fc.client_id
        LEFT JOIN public.billing_gateway_customers gc ON gc.client_id = c.id
       WHERE fc.status IN ('pending','overdue') AND fc.billing_stage = 'released'
         AND (s.only_client_id IS NULL OR fc.client_id = s.only_client_id)
         AND NOT EXISTS (SELECT 1 FROM public.billing_gateway_links l WHERE l.charge_id = fc.id)
         AND fc.due_date >= today - 30
       ORDER BY fc.due_date LIMIT _limit) x),
    -- valor ou vencimento mudou no app depois de enviado
    'update', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
      SELECT fc.id AS charge_id, l.payment_id, fc.amount, fc.due_date, fc.description
        FROM public.finance_charges fc JOIN public.billing_gateway_links l ON l.charge_id = fc.id
       WHERE fc.status IN ('pending','overdue') AND NOT l.cancelled_remote
         AND (l.amount IS DISTINCT FROM fc.amount OR l.due_date IS DISTINCT FROM fc.due_date)
       LIMIT _limit) x),
    -- cancelada no app: cancela no Asaas
    'cancel', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
      SELECT fc.id AS charge_id, l.payment_id
        FROM public.finance_charges fc JOIN public.billing_gateway_links l ON l.charge_id = fc.id
       WHERE fc.status = 'cancelled' AND NOT l.cancelled_remote
       LIMIT _limit) x));
END $$;
REVOKE ALL ON FUNCTION public.asaas_work(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_work(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.asaas_save_customer(_client_id uuid, _customer_id text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.billing_gateway_customers(client_id, customer_id) VALUES (_client_id, _customer_id)
  ON CONFLICT (client_id) DO UPDATE SET customer_id = EXCLUDED.customer_id;
$$;
REVOKE ALL ON FUNCTION public.asaas_save_customer(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_save_customer(uuid, text) TO service_role;

-- Liga a cobrança do app à do Asaas e preenche o link de pagamento na cobrança.
CREATE OR REPLACE FUNCTION public.asaas_link_charge(_charge_id uuid, _payment_id text, _invoice_url text, _amount numeric, _due date, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.billing_gateway_links(charge_id, payment_id, invoice_url, amount, due_date, remote_status)
  VALUES (_charge_id, _payment_id, _invoice_url, _amount, _due, _status)
  ON CONFLICT (charge_id) DO UPDATE SET payment_id = EXCLUDED.payment_id, invoice_url = EXCLUDED.invoice_url,
    amount = EXCLUDED.amount, due_date = EXCLUDED.due_date, remote_status = EXCLUDED.remote_status,
    last_error = NULL, updated_at = now();
  UPDATE public.finance_charges SET gateway = 'asaas', gateway_id = _payment_id, gateway_url = _invoice_url
   WHERE id = _charge_id;
  DELETE FROM public.billing_gateway_issues WHERE charge_id = _charge_id;
END $$;
REVOKE ALL ON FUNCTION public.asaas_link_charge(uuid, text, text, numeric, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_link_charge(uuid, text, text, numeric, date, text) TO service_role;

CREATE OR REPLACE FUNCTION public.asaas_mark_remote(_charge_id uuid, _amount numeric, _due date, _cancelled boolean, _error text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.billing_gateway_links
     SET amount = coalesce(_amount, amount), due_date = coalesce(_due, due_date),
         cancelled_remote = cancelled_remote OR coalesce(_cancelled, false),
         last_error = _error, updated_at = now()
   WHERE charge_id = _charge_id;
$$;
REVOKE ALL ON FUNCTION public.asaas_mark_remote(uuid, numeric, date, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_mark_remote(uuid, numeric, date, boolean, text) TO service_role;

CREATE OR REPLACE FUNCTION public.asaas_issue(_charge_id uuid, _message text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.billing_gateway_issues(charge_id, message) VALUES (_charge_id, left(_message, 300))
  ON CONFLICT (charge_id) DO UPDATE SET message = EXCLUDED.message, updated_at = now();
$$;
REVOKE ALL ON FUNCTION public.asaas_issue(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_issue(uuid, text) TO service_role;

-- 6. Aviso do Asaas: pagamento confirmado dá baixa sozinho e avisa a administração.
CREATE OR REPLACE FUNCTION public.asaas_payment_event(_event_id text, _event text, _payment_id text, _value numeric, _paid_date date, _payload jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.billing_gateway_links; fc public.finance_charges; res text := 'ignored'; cname text; u uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.billing_gateway_events WHERE id = _event_id) THEN RETURN 'duplicate'; END IF;
  SELECT * INTO l FROM public.billing_gateway_links WHERE payment_id = _payment_id;
  IF l.charge_id IS NOT NULL THEN
    SELECT * INTO fc FROM public.finance_charges WHERE id = l.charge_id FOR UPDATE;
    UPDATE public.billing_gateway_links SET remote_status = _event, updated_at = now() WHERE charge_id = l.charge_id;
    IF _event IN ('PAYMENT_RECEIVED','PAYMENT_CONFIRMED') THEN
      IF fc.status = 'paid' THEN res := 'already_paid';
      ELSIF fc.status = 'cancelled' THEN res := 'cancelled_in_app';
      ELSE
        UPDATE public.finance_charges
           SET status = 'paid',
               paid_date = coalesce(_paid_date, (now() AT TIME ZONE 'America/Fortaleza')::date),
               amount_received = round(coalesce(_value, fc.amount), 2)
         WHERE id = fc.id;
        res := 'paid';
      END IF;
    ELSIF _event IN ('PAYMENT_REFUNDED','PAYMENT_PARTIALLY_REFUNDED','PAYMENT_CHARGEBACK_REQUESTED',
                     'PAYMENT_DELETED','PAYMENT_RECEIVED_IN_CASH_UNDONE') THEN
      res := 'needs_review';
    END IF;
    IF res IN ('paid','needs_review','cancelled_in_app') THEN
      SELECT coalesce(trade_name, name) INTO cname FROM public.clients WHERE id = fc.client_id;
      FOR u IN SELECT user_id FROM public.user_roles WHERE role = 'administrator' LOOP
        INSERT INTO public.notifications(user_id, client_id, title, body, link, is_finance)
        VALUES (u, fc.client_id,
          CASE res WHEN 'paid' THEN 'Pagamento recebido: ' || coalesce(cname,'cliente')
                   WHEN 'cancelled_in_app' THEN 'Pagamento de cobrança cancelada: ' || coalesce(cname,'cliente')
                   ELSE 'Confira cobrança no Asaas: ' || coalesce(cname,'cliente') END,
          CASE res WHEN 'paid' THEN fc.description || ' · R$ ' || to_char(coalesce(_value, fc.amount), 'FM999G990D00') || ' · baixa automática pelo Asaas'
                   WHEN 'cancelled_in_app' THEN 'O cliente pagou uma cobrança que está cancelada no app. Confira no Asaas.'
                   ELSE fc.description || ': o Asaas avisou ' || _event || '. A baixa não foi desfeita; confira.' END,
          '/financeiro', true);
      END LOOP;
    END IF;
  END IF;
  INSERT INTO public.billing_gateway_events(id, event, payment_id, charge_id, payload, result)
  VALUES (_event_id, _event, _payment_id, l.charge_id, _payload, res);
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.asaas_payment_event(text, text, text, numeric, date, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_payment_event(text, text, text, numeric, date, jsonb) TO service_role;

-- Página pública de pagamento: o servidor acha a cobrança do Asaas pelo token do link.
CREATE OR REPLACE FUNCTION public.asaas_payment_by_token(_token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('payment_id', l.payment_id, 'invoice_url', l.invoice_url, 'status', fc.status)
    FROM public.finance_charges fc JOIN public.billing_gateway_links l ON l.charge_id = fc.id
   WHERE fc.pay_token = _token AND NOT l.cancelled_remote AND fc.status IN ('pending','overdue');
$$;
REVOKE ALL ON FUNCTION public.asaas_payment_by_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_payment_by_token(text) TO service_role;

-- Chave interna da rotina.
INSERT INTO rsm_private.app_settings(key, value)
VALUES ('asaas_sync_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.asaas_check_key(_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT _key IS NOT NULL AND _key = (SELECT value FROM rsm_private.app_settings WHERE key = 'asaas_sync_key');
$$;
REVOKE ALL ON FUNCTION public.asaas_check_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_check_key(text) TO service_role;

-- 7. Rotina a cada 30 min (só chama o app com a integração ligada).
CREATE OR REPLACE FUNCTION rsm_private.asaas_cron()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE url text; k text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.billing_gateway_settings WHERE id = 1 AND enabled) THEN RETURN; END IF;
  SELECT value INTO url FROM rsm_private.app_settings WHERE key = 'ig_app_url';
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'asaas_sync_key';
  PERFORM net.http_post(url := coalesce(url, 'https://app.rsmmarketing.com.br') || '/api/billing/asaas/sync',
    body := jsonb_build_object('key', k), headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 60000);
END $$;
REVOKE ALL ON FUNCTION rsm_private.asaas_cron() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN PERFORM cron.unschedule('rsm-asaas-sync'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-asaas-sync', '*/30 * * * *', 'SELECT rsm_private.asaas_cron()');
