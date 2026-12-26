-- WhatsApp do RSM (26/12/2026): lembretes de cobrança também pelo WhatsApp oficial da Meta.
-- Só acrescenta colunas e funções. Nada muda até a Rafa ligar "Cobranças pelo WhatsApp"
-- e escolher, cliente por cliente, por onde ele recebe os avisos.

-- 1. Chave geral e canal de cada cliente.
ALTER TABLE public.billing_settings ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS notify_channel text NOT NULL DEFAULT 'email';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clients_notify_channel_check') THEN
    ALTER TABLE public.clients ADD CONSTRAINT clients_notify_channel_check CHECK (notify_channel IN ('email', 'whatsapp', 'both'));
  END IF;
END $$;
COMMENT ON COLUMN public.clients.notify_channel IS 'Por onde o cliente recebe os avisos automáticos: email, whatsapp ou both.';

-- 2. Lembrete automático pelo WhatsApp sai uma vez só por cobrança e momento.
CREATE UNIQUE INDEX IF NOT EXISTS finance_charge_reminders_wa_auto_once
  ON public.finance_charge_reminders(charge_id, kind, channel)
  WHERE channel = 'whatsapp' AND kind IN ('before', 'due', 'after');

-- 3. E-mail: igual ao Lote 15c, mas pula quem escolheu só WhatsApp.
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
      AND NOT rsm_private.is_frozen(cl.id)
      AND nullif(btrim(cl.email), '') IS NOT NULL
      -- só WhatsApp: o e-mail fica de fora, mas volta se o cliente estiver sem número de WhatsApp
      AND NOT (st.whatsapp_enabled AND cl.notify_channel = 'whatsapp' AND nullif(btrim(cl.whatsapp), '') IS NOT NULL)
      AND coalesce(ct.reminders_enabled, NOT EXISTS (
            SELECT 1 FROM public.finance_contracts c2 WHERE c2.client_id = fc.client_id AND NOT c2.reminders_enabled AND c2.status = 'active'))
  ) q
  WHERE NOT EXISTS (SELECT 1 FROM public.finance_charge_reminders x WHERE x.charge_id = q.id AND x.kind = q.kind AND x.channel = 'email');
  RETURN out;
END $$;

-- 4. WhatsApp: mesmas regras do e-mail, para quem escolheu WhatsApp ou os dois.
CREATE OR REPLACE FUNCTION public.due_billing_whatsapp(_key text, _today date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date := coalesce(_today, (now() AT TIME ZONE 'America/Fortaleza')::date);
  st public.billing_settings; out jsonb;
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO st FROM public.billing_settings WHERE id = 1;
  IF st.id IS NULL OR NOT st.reminders_enabled OR NOT st.whatsapp_enabled THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'charge_id', q.id, 'kind', q.kind, 'client_id', q.client_id, 'client_name', q.name, 'responsible', q.responsible,
      'phone', q.phone, 'amount', q.amount, 'due_date', q.due_date, 'competence', q.competence, 'token', q.pay_token)), '[]'::jsonb)
    INTO out
  FROM (
    SELECT fc.*, cl.name, cl.responsible, btrim(cl.whatsapp) AS phone,
      CASE today - fc.due_date WHEN -3 THEN 'before' WHEN 0 THEN 'due' WHEN 2 THEN 'after' END AS kind
    FROM public.finance_charges fc
    JOIN public.clients cl ON cl.id = fc.client_id
    LEFT JOIN public.finance_contracts ct ON ct.id = fc.contract_id
    WHERE fc.status IN ('pending', 'overdue') AND fc.billing_stage = 'released' AND fc.reported_at IS NULL
      AND today - fc.due_date IN (-3, 0, 2)
      AND cl.status = 'active' AND NOT cl.churned AND NOT coalesce(cl.is_internal, false)
      AND NOT rsm_private.is_frozen(cl.id)
      AND cl.notify_channel IN ('whatsapp', 'both')
      AND nullif(btrim(cl.whatsapp), '') IS NOT NULL
      AND coalesce(ct.reminders_enabled, NOT EXISTS (
            SELECT 1 FROM public.finance_contracts c2 WHERE c2.client_id = fc.client_id AND NOT c2.reminders_enabled AND c2.status = 'active'))
  ) q
  WHERE NOT EXISTS (SELECT 1 FROM public.finance_charge_reminders x WHERE x.charge_id = q.id AND x.kind = q.kind AND x.channel = 'whatsapp');
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.due_billing_whatsapp(text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.due_billing_whatsapp(text, date) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_billing_whatsapp(_key text, _charge_id uuid, _kind text, _recipient text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  IF _kind NOT IN ('before', 'due', 'after') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  INSERT INTO public.finance_charge_reminders(charge_id, kind, channel, recipient, sent_by)
  VALUES (_charge_id, _kind, 'whatsapp', left(_recipient, 200), NULL)
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.log_billing_whatsapp(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_billing_whatsapp(text, uuid, text, text) TO anon, authenticated;

-- 5. Reuniões: link de agendamento e lembrete do dia anterior.
CREATE TABLE IF NOT EXISTS public.whatsapp_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  booking_url text,
  meeting_reminders_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.whatsapp_settings(id, booking_url) VALUES (1, 'https://calendar.app.google/fxtS5bwHeVpLXyrh7')
ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.whatsapp_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_settings FROM anon;
GRANT SELECT, UPDATE ON public.whatsapp_settings TO authenticated;
DROP POLICY IF EXISTS wa_settings_read ON public.whatsapp_settings;
CREATE POLICY wa_settings_read ON public.whatsapp_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));
DROP POLICY IF EXISTS wa_settings_admin ON public.whatsapp_settings;
CREATE POLICY wa_settings_admin ON public.whatsapp_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

CREATE TABLE IF NOT EXISTS public.meeting_whatsapp_reminders (
  meeting_id uuid PRIMARY KEY REFERENCES public.meetings(id) ON DELETE CASCADE,
  recipient text,
  sent_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.meeting_whatsapp_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meeting_whatsapp_reminders FROM anon;
GRANT SELECT ON public.meeting_whatsapp_reminders TO authenticated;
DROP POLICY IF EXISTS meeting_wa_read ON public.meeting_whatsapp_reminders;
CREATE POLICY meeting_wa_read ON public.meeting_whatsapp_reminders FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- Reuniões de amanhã (agendadas, com link) de clientes que recebem pelo WhatsApp.
CREATE OR REPLACE FUNCTION public.due_meeting_whatsapp(_key text, _today date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE today date := coalesce(_today, (now() AT TIME ZONE 'America/Fortaleza')::date); out jsonb;
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  IF NOT coalesce((SELECT meeting_reminders_enabled FROM public.whatsapp_settings WHERE id = 1), false) THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'meeting_id', m.id, 'client_name', cl.name, 'responsible', cl.responsible, 'phone', btrim(cl.whatsapp),
      'meeting_date', m.meeting_date, 'meeting_time', m.meeting_time, 'meeting_url', m.meeting_url)), '[]'::jsonb)
    INTO out
  FROM public.meetings m
  JOIN public.clients cl ON cl.id = m.client_id
  WHERE m.meeting_date = today + 1 AND m.status = 'scheduled'
    AND nullif(btrim(m.meeting_url), '') IS NOT NULL AND m.meeting_time IS NOT NULL
    AND cl.status = 'active' AND NOT cl.churned AND NOT coalesce(cl.is_internal, false)
    AND cl.notify_channel IN ('whatsapp', 'both') AND nullif(btrim(cl.whatsapp), '') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.meeting_whatsapp_reminders r WHERE r.meeting_id = m.id);
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.due_meeting_whatsapp(text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.due_meeting_whatsapp(text, date) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_meeting_whatsapp(_key text, _meeting_id uuid, _recipient text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.meeting_whatsapp_reminders(meeting_id, recipient) VALUES (_meeting_id, left(_recipient, 200))
  ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.log_meeting_whatsapp(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_meeting_whatsapp(text, uuid, text) TO anon, authenticated;
