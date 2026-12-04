-- Lote 13 · Cobrança recorrente por plano (opção C: chave Pix da RSM + "Já paguei" com comprovante)
-- Reaproveita contratos, cobranças e o gatilho cobrança → lançamento (sync_finance_charge_to_transaction).
-- Cobranças antigas não mudam: só ganham um link de pagamento e a etapa "liberada".
-- Pronto para Asaas depois: gateway / gateway_id / gateway_url ficam nas cobranças.

-- 1. Planos ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.finance_plans (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9_-]{2,40}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 60),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  months integer NOT NULL DEFAULT 3 CHECK (months BETWEEN 1 AND 36),
  posts integer CHECK (posts IS NULL OR posts BETWEEN 0 AND 200),
  videos integer CHECK (videos IS NULL OR videos BETWEEN 0 AND 200),
  networks text[] NOT NULL DEFAULT '{}',
  includes text NOT NULL DEFAULT '' CHECK (length(includes) <= 2000),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_plans ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_plans TO authenticated;
DROP POLICY IF EXISTS finance_plans_read ON public.finance_plans;
CREATE POLICY finance_plans_read ON public.finance_plans FOR SELECT TO authenticated USING (public.can_finance('view'));
DROP POLICY IF EXISTS finance_plans_manage ON public.finance_plans;
CREATE POLICY finance_plans_manage ON public.finance_plans FOR ALL TO authenticated
  USING (public.can_finance('edit')) WITH CHECK (public.can_finance('edit'));
INSERT INTO public.finance_plans(key, name, amount, months, posts, videos, networks, includes, sort_order) VALUES
  ('basic', 'Basic', 550, 3, NULL, NULL, '{}', '', 1),
  ('exclusive', 'Exclusive', 750, 3, 10, 4, '{Instagram,Facebook}',
   'Calendário de conteúdo mensal, estruturação do perfil e acompanhamento mensal', 2),
  ('premium', 'Premium', 950, 3, NULL, NULL, '{}', '', 3)
ON CONFLICT (key) DO NOTHING;

-- 2. Contrato: plano, duração, renovação, forma preferida, lembretes -----------
ALTER TABLE public.finance_contracts
  ADD COLUMN IF NOT EXISTS plan_key text REFERENCES public.finance_plans(key) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS duration_months integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_method_id uuid REFERENCES public.finance_payment_methods(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reminders_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS renewal_alerted_for date;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'finance_contracts_duration_chk') THEN
    ALTER TABLE public.finance_contracts ADD CONSTRAINT finance_contracts_duration_chk CHECK (duration_months BETWEEN 1 AND 60);
  END IF;
END $$;

-- 3. Cobrança: etapa, link de pagamento, comprovante, gateway -----------------
ALTER TABLE public.finance_charges
  ADD COLUMN IF NOT EXISTS billing_stage text NOT NULL DEFAULT 'released',
  ADD COLUMN IF NOT EXISTS pay_token text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  ADD COLUMN IF NOT EXISTS pix_txid text,
  ADD COLUMN IF NOT EXISTS reported_at timestamptz,
  ADD COLUMN IF NOT EXISTS reported_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS receipt_path text,
  ADD COLUMN IF NOT EXISTS report_note text,
  ADD COLUMN IF NOT EXISTS gateway text NOT NULL DEFAULT 'pix_manual',
  ADD COLUMN IF NOT EXISTS gateway_id text,
  ADD COLUMN IF NOT EXISTS gateway_url text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'finance_charges_billing_stage_chk') THEN
    ALTER TABLE public.finance_charges ADD CONSTRAINT finance_charges_billing_stage_chk
      CHECK (billing_stage IN ('review', 'released', 'to_check'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'finance_charges_gateway_chk') THEN
    ALTER TABLE public.finance_charges ADD CONSTRAINT finance_charges_gateway_chk
      CHECK (gateway IN ('pix_manual', 'asaas', 'manual'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS finance_charges_pay_token ON public.finance_charges(pay_token);
UPDATE public.finance_charges SET pix_txid = 'RSM' || upper(substr(replace(id::text, '-', ''), 1, 22)) WHERE pix_txid IS NULL;

-- Identificador Pix e etapa coerente com o pagamento.
CREATE OR REPLACE FUNCTION rsm_private.charge_billing_defaults() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.pix_txid IS NULL THEN
    NEW.pix_txid := 'RSM' || upper(substr(replace(NEW.id::text, '-', ''), 1, 22));
  END IF;
  -- Paga ou cancelada não fica mais "para conferir" nem "aguardando revisão".
  IF NEW.status IN ('paid', 'cancelled') THEN NEW.billing_stage := 'released'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.charge_billing_defaults() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rsm_private.charge_billing_defaults() TO authenticated, service_role;
DROP TRIGGER IF EXISTS charge_billing_defaults ON public.finance_charges;
CREATE TRIGGER charge_billing_defaults BEFORE INSERT OR UPDATE ON public.finance_charges
FOR EACH ROW EXECUTE FUNCTION rsm_private.charge_billing_defaults();

-- 4. Configuração da cobrança (chave Pix e textos dos lembretes) ----------------
CREATE TABLE IF NOT EXISTS public.billing_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pix_key text NOT NULL DEFAULT '' CHECK (length(pix_key) <= 77),
  pix_key_type text NOT NULL DEFAULT 'cnpj' CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
  merchant_name text NOT NULL DEFAULT 'RSM MARKETING' CHECK (length(merchant_name) <= 60),
  merchant_city text NOT NULL DEFAULT 'FORTALEZA' CHECK (length(merchant_city) <= 30),
  lead_days integer NOT NULL DEFAULT 10 CHECK (lead_days BETWEEN 1 AND 28),
  reminders_enabled boolean NOT NULL DEFAULT true,
  reminder_before text NOT NULL,
  reminder_due text NOT NULL,
  reminder_after text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid()
);
ALTER TABLE public.billing_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.billing_settings TO authenticated;
DROP POLICY IF EXISTS billing_settings_read ON public.billing_settings;
CREATE POLICY billing_settings_read ON public.billing_settings FOR SELECT TO authenticated USING (public.can_finance('view'));
DROP POLICY IF EXISTS billing_settings_edit ON public.billing_settings;
CREATE POLICY billing_settings_edit ON public.billing_settings FOR UPDATE TO authenticated
  USING (public.can_finance('edit')) WITH CHECK (public.can_finance('edit'));
INSERT INTO public.billing_settings(id, reminder_before, reminder_due, reminder_after) VALUES (1,
  'Oi, {nome}! Passando para lembrar que a mensalidade de {mes} ({valor}) vence dia {data} 💜✨ Pix aqui: {link}. Obrigada!',
  'Oi, {nome}! Hoje é o vencimento da mensalidade de {mes} ({valor}). Segue o link para pagamento: {link} 💜✨ Obrigada!',
  'Oi, {nome}! Não identifiquei o pagamento da mensalidade de {mes} ainda. Consegue verificar até amanhã? Link: {link}. Se já pagou, me manda o comprovante que eu dou baixa 💜✨ Obrigada!')
ON CONFLICT (id) DO NOTHING;

-- 5. Histórico de lembretes ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.finance_charge_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id uuid NOT NULL REFERENCES public.finance_charges(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('before', 'due', 'after', 'overdue_alert', 'manual')),
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp', 'alert')),
  recipient text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  sent_by uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS finance_charge_reminders_charge ON public.finance_charge_reminders(charge_id, sent_at DESC);
-- Lembretes automáticos (e-mail e alerta) saem uma vez só por cobrança.
CREATE UNIQUE INDEX IF NOT EXISTS finance_charge_reminders_auto_once
  ON public.finance_charge_reminders(charge_id, kind, channel) WHERE channel IN ('email', 'alert');
ALTER TABLE public.finance_charge_reminders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.finance_charge_reminders TO authenticated;
DROP POLICY IF EXISTS charge_reminders_read ON public.finance_charge_reminders;
CREATE POLICY charge_reminders_read ON public.finance_charge_reminders FOR SELECT TO authenticated USING (public.can_finance('view'));
DROP POLICY IF EXISTS charge_reminders_log_whatsapp ON public.finance_charge_reminders;
CREATE POLICY charge_reminders_log_whatsapp ON public.finance_charge_reminders FOR INSERT TO authenticated
  WITH CHECK (public.can_finance('edit') AND channel = 'whatsapp' AND sent_by = auth.uid());

-- 6. Geração das mensalidades: 10 dias antes do vencimento ------------------------
-- Mesmas regras de antes (contratos ativos com cobrança automática, depois serviços sem contrato),
-- agora olhando o vencimento que cai daqui a "lead_days" dias. Cliente interno fica de fora.
-- A primeira cobrança de cada cliente nasce "aguardando revisão".
CREATE OR REPLACE FUNCTION rsm_private.generate_recurring_charges() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c record; s record; created int := 0; step int; day_of_month int; due date; months_elapsed int; anchor date;
  lead int := coalesce((SELECT lead_days FROM public.billing_settings WHERE id = 1), 10);
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
  target date;
  month_start date; month_end date; first_charge boolean;
BEGIN
  IF NOT ((auth.uid() IS NULL AND current_setting('role', true) IN ('none', 'postgres', 'service_role')) OR public.can_finance('edit')) THEN
    RAISE EXCEPTION 'A automação financeira exige permissão de edição' USING ERRCODE = '42501';
  END IF;
  -- Olha do dia de hoje até hoje + lead: gera o vencimento que já entrou na janela.
  FOREACH target IN ARRAY ARRAY[today, today + lead] LOOP
    month_start := date_trunc('month', target)::date;
    month_end := (month_start + interval '1 month')::date;

    FOR c IN
      SELECT ct.* FROM public.finance_contracts ct
      JOIN public.clients cl ON cl.id = ct.client_id
      WHERE ct.status = 'active' AND ct.auto_billing AND ct.periodicity <> 'once'
        AND cl.status = 'active' AND NOT cl.churned AND NOT coalesce(cl.is_internal, false)
        AND (ct.start_date IS NULL OR ct.start_date <= today + lead)
    LOOP
      step := CASE c.periodicity WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'semiannual' THEN 6 WHEN 'annual' THEN 12 ELSE 1 END;
      anchor := coalesce(c.start_date, c.created_at::date);
      months_elapsed := (extract(year FROM month_start)::int * 12 + extract(month FROM month_start)::int)
                      - (extract(year FROM anchor)::int * 12 + extract(month FROM anchor)::int);
      IF months_elapsed < 0 OR (months_elapsed % step) <> 0 THEN CONTINUE; END IF;
      day_of_month := least(greatest(coalesce(c.due_day, 5), 1), 28);
      due := make_date(extract(year FROM month_start)::int, extract(month FROM month_start)::int, day_of_month);
      -- Só dentro da janela (vencimento até hoje + lead), não antes do início nem depois do término.
      IF due > today + lead OR due < today THEN CONTINUE; END IF;
      IF c.start_date IS NOT NULL AND due < c.start_date THEN CONTINUE; END IF;
      IF c.end_date IS NOT NULL AND due > c.end_date THEN CONTINUE; END IF;
      IF EXISTS (SELECT 1 FROM public.finance_charges fc WHERE fc.contract_id = c.id AND fc.due_date >= month_start AND fc.due_date < month_end) THEN
        CONTINUE;
      END IF;
      first_charge := NOT EXISTS (SELECT 1 FROM public.finance_charges fc WHERE fc.client_id = c.client_id AND fc.status <> 'cancelled');
      INSERT INTO public.finance_charges (client_id, contract_id, service_key, service_label, description, amount, due_date,
        status, notes, payment_method_id, billing_stage)
      VALUES (c.client_id, c.id, c.service_key, c.service_label,
        coalesce(c.service_label, 'Contrato') || ' · mensalidade de ' || to_char(due, 'MM/YYYY'),
        c.amount, due, 'pending', 'Gerada automaticamente pela recorrência do contrato', c.payment_method_id,
        CASE WHEN first_charge THEN 'review' ELSE 'released' END);
      UPDATE public.finance_contracts SET last_billed_on = due WHERE id = c.id;
      created := created + 1;
    END LOOP;

    FOR s IN
      SELECT cs.* FROM public.client_services cs
      JOIN public.clients cl ON cl.id = cs.client_id
      WHERE cs.situation = 'active' AND cs.auto_billing AND coalesce(cs.amount, 0) > 0
        AND cl.status = 'active' AND NOT cl.churned AND NOT coalesce(cl.is_internal, false)
        AND (cs.start_date IS NULL OR cs.start_date <= today + lead)
        -- Contrato com cobrança automática cobre o serviço (ou o cliente todo, se não tiver serviço vinculado).
        AND NOT EXISTS (SELECT 1 FROM public.finance_contracts ct WHERE ct.client_id = cs.client_id
                          AND (ct.service_key = cs.service_key OR ct.service_key IS NULL)
                          AND ct.status = 'active' AND ct.auto_billing)
    LOOP
      day_of_month := least(greatest(coalesce(s.billing_day, 5), 1), 28);
      due := make_date(extract(year FROM month_start)::int, extract(month FROM month_start)::int, day_of_month);
      IF due > today + lead OR due < today THEN CONTINUE; END IF;
      IF s.start_date IS NOT NULL AND due < s.start_date THEN CONTINUE; END IF;
      IF EXISTS (SELECT 1 FROM public.finance_charges fc WHERE fc.client_id = s.client_id AND fc.service_key = s.service_key
                   AND fc.contract_id IS NULL AND fc.due_date >= month_start AND fc.due_date < month_end) THEN
        CONTINUE;
      END IF;
      first_charge := NOT EXISTS (SELECT 1 FROM public.finance_charges fc WHERE fc.client_id = s.client_id AND fc.status <> 'cancelled');
      INSERT INTO public.finance_charges (client_id, service_key, service_label, description, amount, due_date, status, notes, billing_stage)
      VALUES (s.client_id, s.service_key, coalesce(s.label, s.service_key),
        coalesce(s.label, s.service_key) || ' · mensalidade de ' || to_char(due, 'MM/YYYY'),
        s.amount, due, 'pending', 'Gerada automaticamente pelo serviço ativo do cliente',
        CASE WHEN first_charge THEN 'review' ELSE 'released' END);
      UPDATE public.client_services SET last_billed_on = due WHERE id = s.id;
      created := created + 1;
    END LOOP;
  END LOOP;
  RETURN created;
END $$;
REVOKE ALL ON FUNCTION rsm_private.generate_recurring_charges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rsm_private.generate_recurring_charges() TO authenticated, service_role;

-- 7. Rotina diária: gera cobranças, avisa renovação (15 dias) e atraso de 7 dias, chama os e-mails ----
CREATE OR REPLACE FUNCTION rsm_private.billing_daily() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
  r record; staff record; generated int; renewals int := 0; late int := 0; url text; k text;
BEGIN
  generated := rsm_private.generate_recurring_charges();

  FOR r IN
    SELECT ct.id, ct.end_date, ct.client_id, cl.name FROM public.finance_contracts ct
    JOIN public.clients cl ON cl.id = ct.client_id
    WHERE ct.status = 'active' AND ct.end_date IS NOT NULL
      AND ct.end_date BETWEEN today AND today + 15
      AND ct.renewal_alerted_for IS DISTINCT FROM ct.end_date
      AND cl.status = 'active' AND NOT cl.churned
  LOOP
    FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator', 'team') LOOP
      INSERT INTO public.notifications(user_id, title, body, link)
      VALUES (staff.user_id, 'Contrato de ' || r.name || ' termina em ' || to_char(r.end_date, 'DD/MM') || ': renovar?',
              'Confira o plano e o valor antes de renovar.', '/financeiro/contratos');
    END LOOP;
    UPDATE public.finance_contracts SET renewal_alerted_for = r.end_date WHERE id = r.id;
    renewals := renewals + 1;
  END LOOP;

  FOR r IN
    SELECT fc.id, fc.amount, fc.due_date, cl.name FROM public.finance_charges fc
    JOIN public.clients cl ON cl.id = fc.client_id
    WHERE fc.status IN ('pending', 'overdue') AND fc.billing_stage = 'released'
      AND fc.due_date <= today - 7 AND fc.due_date > today - 60
      AND NOT EXISTS (SELECT 1 FROM public.finance_charge_reminders x WHERE x.charge_id = fc.id AND x.kind = 'overdue_alert')
  LOOP
    FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator', 'team') LOOP
      INSERT INTO public.notifications(user_id, title, body, link)
      VALUES (staff.user_id, 'Mensalidade de ' || r.name || ' vencida há 7 dias',
              'R$ ' || to_char(r.amount, 'FM999G990D00') || ' venceu em ' || to_char(r.due_date, 'DD/MM') || '. Vale conversar e renegociar.',
              '/inicio');
    END LOOP;
    INSERT INTO public.finance_charge_reminders(charge_id, kind, channel, recipient, sent_by) VALUES (r.id, 'overdue_alert', 'alert', 'equipe', NULL);
    late := late + 1;
  END LOOP;

  SELECT value INTO url FROM rsm_private.app_settings WHERE key = 'app_url';
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'reminder_key';
  IF url IS NOT NULL AND k IS NOT NULL THEN
    PERFORM net.http_post(url := url || '/api/billing/reminders', body := jsonb_build_object('key', k),
                          headers := jsonb_build_object('Content-Type', 'application/json'));
  END IF;
  RETURN jsonb_build_object('generated', generated, 'renewal_alerts', renewals, 'late_alerts', late);
END $$;
REVOKE ALL ON FUNCTION rsm_private.billing_daily() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rsm-billing-daily') THEN PERFORM cron.unschedule('rsm-billing-daily'); END IF;
  -- 9h15 em Fortaleza.
  PERFORM cron.schedule('rsm-billing-daily', '15 12 * * *', 'select rsm_private.billing_daily();');
END $$;

-- 8. Lembretes por e-mail: o app pede os devidos (com a chave) e registra cada envio ----
-- _today só serve para simular datas nos testes (também exige a chave).
CREATE OR REPLACE FUNCTION public.due_billing_reminders(_key text, _today date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := coalesce(_today, (now() AT TIME ZONE 'America/Fortaleza')::date);
  st public.billing_settings; out jsonb;
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO st FROM public.billing_settings WHERE id = 1;
  IF st.id IS NULL OR NOT st.reminders_enabled THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'charge_id', q.id, 'kind', q.kind, 'client_id', q.client_id, 'client_name', q.name, 'responsible', q.responsible,
      'email', q.email, 'amount', q.amount, 'due_date', q.due_date, 'competence', q.competence, 'token', q.pay_token,
      'template', CASE q.kind WHEN 'before' THEN st.reminder_before WHEN 'due' THEN st.reminder_due ELSE st.reminder_after END)), '[]'::jsonb)
    INTO out
  FROM (
    SELECT fc.*, cl.name, cl.responsible, btrim(cl.email) AS email,
      CASE today - fc.due_date WHEN -3 THEN 'before' WHEN 0 THEN 'due' WHEN 2 THEN 'after' END AS kind
    FROM public.finance_charges fc
    JOIN public.clients cl ON cl.id = fc.client_id
    LEFT JOIN public.finance_contracts ct ON ct.id = fc.contract_id
    WHERE fc.status IN ('pending', 'overdue') AND fc.billing_stage = 'released' AND fc.reported_at IS NULL
      AND today - fc.due_date IN (-3, 0, 2)
      AND cl.status = 'active' AND NOT cl.churned AND NOT coalesce(cl.is_internal, false)
      AND nullif(btrim(cl.email), '') IS NOT NULL
      AND coalesce(ct.reminders_enabled, NOT EXISTS (
            SELECT 1 FROM public.finance_contracts c2 WHERE c2.client_id = fc.client_id AND NOT c2.reminders_enabled AND c2.status = 'active'))
  ) q
  WHERE NOT EXISTS (SELECT 1 FROM public.finance_charge_reminders x WHERE x.charge_id = q.id AND x.kind = q.kind AND x.channel = 'email');
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.due_billing_reminders(text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.due_billing_reminders(text, date) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_billing_reminder(_key text, _charge_id uuid, _kind text, _recipient text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.finance_charge_reminders(charge_id, kind, channel, recipient, sent_by)
  VALUES (_charge_id, _kind, 'email', left(_recipient, 200), NULL)
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.log_billing_reminder(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_billing_reminder(text, uuid, text, text) TO anon, authenticated;

-- 9. Página pública de pagamento (/pagar/<token>) ----------------------------------
CREATE OR REPLACE FUNCTION public.public_charge(_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE fc public.finance_charges; cl public.clients; st public.billing_settings;
BEGIN
  IF _token IS NULL OR length(_token) < 32 THEN RETURN NULL; END IF;
  SELECT * INTO fc FROM public.finance_charges WHERE pay_token = _token;
  IF fc.id IS NULL OR fc.status = 'cancelled' OR fc.billing_stage = 'review' THEN RETURN NULL; END IF;
  IF fc.status = 'paid' AND fc.paid_date < (now() AT TIME ZONE 'America/Fortaleza')::date - 90 THEN RETURN NULL; END IF;
  SELECT * INTO cl FROM public.clients WHERE id = fc.client_id;
  SELECT * INTO st FROM public.billing_settings WHERE id = 1;
  RETURN jsonb_build_object(
    'client_name', coalesce(cl.trade_name, cl.name), 'responsible', cl.responsible,
    'description', fc.description, 'service_label', fc.service_label,
    'amount', fc.amount, 'due_date', fc.due_date, 'competence', fc.competence,
    'status', CASE WHEN fc.status = 'pending' AND fc.due_date < (now() AT TIME ZONE 'America/Fortaleza')::date THEN 'overdue' ELSE fc.status::text END,
    'paid_date', fc.paid_date, 'reported_at', fc.reported_at, 'stage', fc.billing_stage,
    'txid', fc.pix_txid, 'gateway', fc.gateway, 'gateway_url', fc.gateway_url,
    'pix_key', st.pix_key, 'pix_key_type', st.pix_key_type, 'merchant_name', st.merchant_name, 'merchant_city', st.merchant_city);
END $$;
REVOKE ALL ON FUNCTION public.public_charge(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_charge(text) TO anon, authenticated;

-- Comprovantes: arquivos em payment-receipts/<token>/..., enviados por quem tem o link.
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-receipts', 'payment-receipts', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.receipt_upload_allowed(_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.finance_charges fc
    WHERE fc.pay_token = split_part(_path, '/', 1) AND length(split_part(_path, '/', 1)) >= 32
      AND fc.status IN ('pending', 'overdue') AND fc.billing_stage <> 'review');
$$;
REVOKE ALL ON FUNCTION public.receipt_upload_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.receipt_upload_allowed(text) TO anon, authenticated;

DROP POLICY IF EXISTS payment_receipts_upload ON storage.objects;
CREATE POLICY payment_receipts_upload ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'payment-receipts' AND public.receipt_upload_allowed(name));
DROP POLICY IF EXISTS payment_receipts_staff_read ON storage.objects;
CREATE POLICY payment_receipts_staff_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'payment-receipts' AND public.can_finance('view'));

-- "Já paguei": comprovante obrigatório; a cobrança vai para "Conferir" (nunca baixa automática).
CREATE OR REPLACE FUNCTION public.public_report_payment(_token text, _path text, _amount numeric, _note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE fc public.finance_charges; cname text; staff record;
BEGIN
  SELECT * INTO fc FROM public.finance_charges WHERE pay_token = _token FOR UPDATE;
  IF fc.id IS NULL OR length(_token) < 32 OR fc.billing_stage = 'review' THEN RAISE EXCEPTION 'Link de pagamento inválido.'; END IF;
  IF fc.status = 'paid' THEN RETURN jsonb_build_object('status', 'paid'); END IF;
  IF fc.status = 'cancelled' THEN RAISE EXCEPTION 'Esta cobrança foi cancelada.'; END IF;
  IF _path IS NULL OR split_part(_path, '/', 1) <> _token
     OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'payment-receipts' AND o.name = _path) THEN
    RAISE EXCEPTION 'Envie o comprovante para confirmar o pagamento.';
  END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 1000000 THEN RAISE EXCEPTION 'Informe o valor pago.'; END IF;
  UPDATE public.finance_charges
     SET billing_stage = 'to_check', reported_at = now(), reported_amount = round(_amount, 2),
         receipt_path = _path, report_note = nullif(left(btrim(coalesce(_note, '')), 500), '')
   WHERE id = fc.id;
  SELECT name INTO cname FROM public.clients WHERE id = fc.client_id;
  FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator', 'team') LOOP
    INSERT INTO public.notifications(user_id, title, body, link)
    VALUES (staff.user_id, cname || ' informou o pagamento',
            'Comprovante de R$ ' || to_char(_amount, 'FM999G990D00')
              || CASE WHEN round(_amount, 2) <> fc.amount THEN ' (valor diferente de R$ ' || to_char(fc.amount, 'FM999G990D00') || ')' ELSE '' END
              || '. Confira e dê baixa.', '/financeiro/receber?status=to_check');
  END LOOP;
  INSERT INTO public.client_timeline(client_id, event_type, title, detail, visibility, actor_id)
  VALUES (fc.client_id, 'payment_reported', 'Pagamento informado pelo cliente',
          fc.description || ' · comprovante enviado', 'internal', auth.uid());
  RETURN jsonb_build_object('status', 'to_check');
END $$;
REVOKE ALL ON FUNCTION public.public_report_payment(text, text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_report_payment(text, text, numeric, text) TO anon, authenticated;

-- 10. Confirmação pela equipe: idempotente (confirmar duas vezes não duplica a baixa) ----
CREATE OR REPLACE FUNCTION public.confirm_charge_payment(_charge_id uuid, _amount numeric, _paid_date date,
  _payment_method_id uuid DEFAULT NULL, _accept_difference boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE fc public.finance_charges;
BEGIN
  IF NOT public.can_finance('edit') THEN RAISE EXCEPTION 'Sem permissão para dar baixa' USING ERRCODE = '42501'; END IF;
  SELECT * INTO fc FROM public.finance_charges WHERE id = _charge_id FOR UPDATE;
  IF fc.id IS NULL THEN RAISE EXCEPTION 'Cobrança não encontrada'; END IF;
  IF fc.status = 'paid' THEN RETURN 'already_paid'; END IF;
  IF fc.status = 'cancelled' THEN RAISE EXCEPTION 'Cobrança cancelada'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Informe o valor recebido'; END IF;
  IF round(_amount, 2) <> fc.amount AND NOT _accept_difference THEN
    UPDATE public.finance_charges SET billing_stage = 'to_check' WHERE id = fc.id;
    RETURN 'different_amount';
  END IF;
  UPDATE public.finance_charges
     SET status = 'paid', paid_date = coalesce(_paid_date, (now() AT TIME ZONE 'America/Fortaleza')::date),
         amount_received = round(_amount, 2),
         payment_method_id = coalesce(_payment_method_id, fc.payment_method_id)
   WHERE id = fc.id;
  RETURN 'paid';
END $$;
REVOKE ALL ON FUNCTION public.confirm_charge_payment(uuid, numeric, date, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_charge_payment(uuid, numeric, date, uuid, boolean) TO authenticated;

-- 11. Portal do cliente: link de pagamento das próprias cobranças ---------------------
CREATE OR REPLACE FUNCTION public.my_charge_links() RETURNS TABLE(charge_id uuid, pay_token text, billing_stage text, reported_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT fc.id, CASE WHEN fc.billing_stage = 'review' THEN NULL ELSE fc.pay_token END, fc.billing_stage, fc.reported_at
  FROM public.finance_charges fc
  JOIN public.clients c ON c.id = fc.client_id
  WHERE c.user_id = auth.uid() AND fc.status <> 'cancelled'
    AND EXISTS (SELECT 1 FROM public.client_portal_settings s WHERE s.client_id = c.id AND s.can_view_finance);
$$;
REVOKE ALL ON FUNCTION public.my_charge_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_charge_links() TO authenticated;
