-- Lote 15c (adendo ao Lote 15) · Situação "Congelado" para clientes em negociação.
-- Nada muda em cliente real ao aplicar: só cria estruturas e ajusta as rotinas para respeitar o congelamento.

-- 0. Novo status de cobrança: "Em negociação" ------------------------------------------
ALTER TYPE public.finance_status ADD VALUE IF NOT EXISTS 'negotiation';
ALTER TABLE public.finance_charges ADD COLUMN IF NOT EXISTS pre_negotiation_status text;

-- 1. Congelamentos ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_freezes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('price_negotiation', 'late_payment', 'client_pause', 'other')),
  reason_text text NOT NULL DEFAULT '' CHECK (length(reason_text) <= 500),
  review_date date NOT NULL,
  deliveries text NOT NULL CHECK (deliveries IN ('pause', 'continue')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reactivated', 'renegotiated', 'closed')),
  started_on date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Fortaleza')::date,
  ended_on date,
  outcome_note text NOT NULL DEFAULT '' CHECK (length(outcome_note) <= 1000),
  review_notified_for date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CHECK (reason <> 'other' OR length(btrim(reason_text)) > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS client_freezes_one_open ON public.client_freezes(client_id) WHERE status = 'open';
ALTER TABLE public.client_freezes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_freezes FROM anon;
GRANT SELECT ON public.client_freezes TO authenticated;
DROP POLICY IF EXISTS client_freezes_staff_read ON public.client_freezes;
CREATE POLICY client_freezes_staff_read ON public.client_freezes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- Linha do tempo da negociação (aba Financeiro da ficha) -------------------------------
CREATE TABLE IF NOT EXISTS public.client_freeze_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  freeze_id uuid REFERENCES public.client_freezes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('frozen', 'proposal', 'client_reply', 'agreement', 'note', 'postponed',
                                     'reactivated', 'renegotiated', 'closed')),
  happened_on date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Fortaleza')::date,
  text text NOT NULL DEFAULT '' CHECK (length(text) <= 2000),
  amount numeric(12,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS client_freeze_events_client ON public.client_freeze_events(client_id, happened_on DESC);
ALTER TABLE public.client_freeze_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_freeze_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_freeze_events TO authenticated;
DROP POLICY IF EXISTS client_freeze_events_read ON public.client_freeze_events;
CREATE POLICY client_freeze_events_read ON public.client_freeze_events FOR SELECT TO authenticated
  USING (public.can_finance('view'));
DROP POLICY IF EXISTS client_freeze_events_write ON public.client_freeze_events;
CREATE POLICY client_freeze_events_write ON public.client_freeze_events FOR ALL TO authenticated
  USING (public.can_finance('edit') AND kind IN ('proposal', 'client_reply', 'agreement', 'note'))
  WITH CHECK (public.can_finance('edit') AND kind IN ('proposal', 'client_reply', 'agreement', 'note'));

-- Posts pausados (guardam o status anterior para voltar igual) e meses fora do saldo ---------
CREATE TABLE IF NOT EXISTS public.client_freeze_posts (
  freeze_id uuid NOT NULL REFERENCES public.client_freezes(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  prev_status public.post_status NOT NULL,
  PRIMARY KEY (freeze_id, post_id)
);
ALTER TABLE public.client_freeze_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_freeze_posts FROM anon;
GRANT SELECT ON public.client_freeze_posts TO authenticated;
DROP POLICY IF EXISTS client_freeze_posts_read ON public.client_freeze_posts;
CREATE POLICY client_freeze_posts_read ON public.client_freeze_posts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

CREATE TABLE IF NOT EXISTS public.client_freeze_months (
  freeze_id uuid NOT NULL REFERENCES public.client_freezes(id) ON DELETE CASCADE,
  year integer NOT NULL,
  month integer NOT NULL,
  adjustment integer NOT NULL,
  PRIMARY KEY (freeze_id, year, month)
);
ALTER TABLE public.client_freeze_months ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_freeze_months FROM anon;
GRANT SELECT ON public.client_freeze_months TO authenticated;
DROP POLICY IF EXISTS client_freeze_months_read ON public.client_freeze_months;
CREATE POLICY client_freeze_months_read ON public.client_freeze_months FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- 2. Funções internas ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION rsm_private.freeze_can_manage() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.has_role(auth.uid(), 'administrator') OR public.can_finance('edit');
$$;
REVOKE ALL ON FUNCTION rsm_private.freeze_can_manage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rsm_private.freeze_can_manage() TO authenticated;

CREATE OR REPLACE FUNCTION rsm_private.is_frozen(_client_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.client_freezes z WHERE z.client_id = _client_id AND z.status = 'open');
$$;
REVOKE ALL ON FUNCTION rsm_private.is_frozen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rsm_private.is_frozen(uuid) TO authenticated, service_role;

-- Mês com entregas pausadas não conta no saldo do plano: ajuste de -cota no mês (uma vez por mês).
CREATE OR REPLACE FUNCTION rsm_private.freeze_apply_month(_freeze_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE z public.client_freezes; q int; y int; m int;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  SELECT * INTO z FROM public.client_freezes WHERE id = _freeze_id;
  IF z.id IS NULL OR z.status <> 'open' OR z.deliveries <> 'pause' THEN RETURN; END IF;
  y := extract(year FROM today)::int; m := extract(month FROM today)::int;
  IF EXISTS (SELECT 1 FROM public.client_freeze_months WHERE freeze_id = z.id AND year = y AND month = m) THEN RETURN; END IF;
  -- Mês já fechado não muda.
  IF EXISTS (SELECT 1 FROM public.client_post_ledger WHERE client_id = z.client_id AND year = y AND month = m AND closed_at IS NOT NULL) THEN RETURN; END IF;
  SELECT coalesce(monthly_post_quota, 0) INTO q FROM public.clients WHERE id = z.client_id;
  IF q <= 0 THEN RETURN; END IF;
  INSERT INTO public.client_post_ledger(client_id, year, month, contracted, adjustment, adjustment_note)
  VALUES (z.client_id, y, m, q, -q, 'Congelado com entregas pausadas: o mês não conta no saldo')
  ON CONFLICT (client_id, year, month) DO UPDATE
    SET adjustment = public.client_post_ledger.adjustment - q,
        adjustment_note = 'Congelado com entregas pausadas: o mês não conta no saldo', updated_at = now();
  INSERT INTO public.client_freeze_months(freeze_id, year, month, adjustment) VALUES (z.id, y, m, -q);
END $$;
REVOKE ALL ON FUNCTION rsm_private.freeze_apply_month(uuid) FROM PUBLIC, anon, authenticated;

-- Devolve cobranças e posts ao normal e fecha o congelamento.
CREATE OR REPLACE FUNCTION rsm_private.freeze_release(_freeze_id uuid, _status text, _note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE z public.client_freezes;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  SELECT * INTO z FROM public.client_freezes WHERE id = _freeze_id FOR UPDATE;
  IF z.id IS NULL OR z.status <> 'open' THEN RAISE EXCEPTION 'Este congelamento já foi resolvido.'; END IF;
  UPDATE public.finance_charges
     SET status = coalesce(pre_negotiation_status, 'pending')::public.finance_status, pre_negotiation_status = NULL
   WHERE client_id = z.client_id AND status = 'negotiation';
  UPDATE public.posts p SET status = fp.prev_status, updated_at = now()
    FROM public.client_freeze_posts fp
   WHERE fp.freeze_id = z.id AND p.id = fp.post_id AND p.status = 'archived';
  UPDATE public.client_freezes
     SET status = _status, ended_on = today, ended_by = auth.uid(), outcome_note = left(coalesce(_note, ''), 1000)
   WHERE id = z.id;
  INSERT INTO public.client_freeze_events(client_id, freeze_id, kind, text, created_by)
  VALUES (z.client_id, z.id, _status, left(coalesce(_note, ''), 2000), auth.uid());
END $$;
REVOKE ALL ON FUNCTION rsm_private.freeze_release(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- 3. Ações (admin ou quem edita o financeiro) -------------------------------------------------
CREATE OR REPLACE FUNCTION public.freeze_client(_client_id uuid, _reason text, _reason_text text, _review_date date, _deliveries text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cl public.clients; fid uuid; n_charges int; n_posts int;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF NOT rsm_private.freeze_can_manage() THEN RAISE EXCEPTION 'Só administrador ou financeiro congela cliente' USING ERRCODE = '42501'; END IF;
  SELECT * INTO cl FROM public.clients WHERE id = _client_id;
  IF cl.id IS NULL THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  IF cl.churned OR cl.status = 'inactive' THEN RAISE EXCEPTION 'Cliente encerrado não pode ser congelado'; END IF;
  IF coalesce(cl.is_internal, false) THEN RAISE EXCEPTION 'O cliente interno não é congelado'; END IF;
  IF rsm_private.is_frozen(_client_id) THEN RAISE EXCEPTION 'Este cliente já está congelado'; END IF;
  IF EXISTS (SELECT 1 FROM public.client_exits WHERE client_id = _client_id AND status = 'in_progress') THEN
    RAISE EXCEPTION 'Este cliente está em saída';
  END IF;
  IF _review_date IS NULL OR _review_date < today THEN RAISE EXCEPTION 'Escolha uma data de revisão a partir de hoje'; END IF;

  INSERT INTO public.client_freezes(client_id, reason, reason_text, review_date, deliveries, created_by)
  VALUES (_client_id, _reason, btrim(coalesce(_reason_text, '')), _review_date, _deliveries, auth.uid())
  RETURNING id INTO fid;

  -- Cobranças abertas ficam "Em negociação" (guardam o status para voltar igual).
  UPDATE public.finance_charges SET pre_negotiation_status = status::text, status = 'negotiation'
   WHERE client_id = _client_id AND status IN ('pending', 'overdue');
  GET DIAGNOSTICS n_charges = ROW_COUNT;

  n_posts := 0;
  IF _deliveries = 'pause' THEN
    -- Posts futuros saem do calendário ativo (arquivados, sem apagar; voltam ao status anterior depois).
    INSERT INTO public.client_freeze_posts(freeze_id, post_id, prev_status)
    SELECT fid, p.id, p.status FROM public.posts p
     WHERE p.client_id = _client_id AND p.scheduled_date >= today
       AND p.status NOT IN ('published', 'archived', 'rejected');
    UPDATE public.posts p SET status = 'archived', updated_at = now()
      FROM public.client_freeze_posts fp WHERE fp.freeze_id = fid AND p.id = fp.post_id;
    GET DIAGNOSTICS n_posts = ROW_COUNT;
    PERFORM rsm_private.freeze_apply_month(fid);
  END IF;

  INSERT INTO public.client_freeze_events(client_id, freeze_id, kind, text, created_by)
  VALUES (_client_id, fid, 'frozen',
    'Congelado · revisão em ' || to_char(_review_date, 'DD/MM/YYYY') || ' · entregas ' ||
    CASE _deliveries WHEN 'pause' THEN 'pausadas (' || n_posts || ' post(s) fora do calendário)' ELSE 'continuando' END ||
    ' · ' || n_charges || ' cobrança(s) em negociação', auth.uid());
  RETURN fid;
END $$;
REVOKE ALL ON FUNCTION public.freeze_client(uuid, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.freeze_client(uuid, text, text, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.reactivate_frozen_client(_freeze_id uuid, _note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT rsm_private.freeze_can_manage() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
  PERFORM rsm_private.freeze_release(_freeze_id, 'reactivated', coalesce(nullif(btrim(_note), ''), 'Reativado'));
END $$;
REVOKE ALL ON FUNCTION public.reactivate_frozen_client(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reactivate_frozen_client(uuid, text) TO authenticated;

-- Acordo: cancela as cobranças em negociação ("renegociada") e cria as do acordo.
-- _installments: [{"amount": 300, "due_date": "2026-12-20", "description": "..."}]
CREATE OR REPLACE FUNCTION public.renegotiate_frozen_client(_freeze_id uuid, _kind text, _note text, _installments jsonb,
  _contract_amount numeric DEFAULT NULL, _plan_key text DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE z public.client_freezes; it jsonb; n int := 0; total numeric := 0; i int := 0; cnt int; old_total numeric;
  kind_label text;
BEGIN
  IF NOT rsm_private.freeze_can_manage() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
  SELECT * INTO z FROM public.client_freezes WHERE id = _freeze_id;
  IF z.id IS NULL OR z.status <> 'open' THEN RAISE EXCEPTION 'Este congelamento já foi resolvido.'; END IF;
  IF _kind NOT IN ('discount', 'installments', 'new_plan', 'new_value') THEN RAISE EXCEPTION 'Tipo de acordo inválido'; END IF;
  IF jsonb_typeof(coalesce(_installments, '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Parcelas inválidas'; END IF;
  cnt := jsonb_array_length(coalesce(_installments, '[]'::jsonb));
  IF cnt > 24 THEN RAISE EXCEPTION 'No máximo 24 parcelas'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(_installments, '[]'::jsonb)) LOOP
    IF (it->>'amount')::numeric IS NULL OR (it->>'amount')::numeric <= 0 OR (it->>'due_date')::date IS NULL THEN
      RAISE EXCEPTION 'Cada parcela precisa de valor e vencimento';
    END IF;
  END LOOP;
  kind_label := CASE _kind WHEN 'discount' THEN 'desconto' WHEN 'installments' THEN 'parcelamento'
                           WHEN 'new_plan' THEN 'novo plano' ELSE 'novo valor' END;

  SELECT coalesce(sum(amount), 0) INTO old_total FROM public.finance_charges WHERE client_id = z.client_id AND status = 'negotiation';
  UPDATE public.finance_charges
     SET status = 'cancelled', pre_negotiation_status = NULL,
         notes = left('Cancelada: renegociada (' || kind_label || ')' || coalesce(' · ' || nullif(notes, ''), ''), 2000)
   WHERE client_id = z.client_id AND status = 'negotiation';

  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(_installments, '[]'::jsonb)) LOOP
    i := i + 1;
    INSERT INTO public.finance_charges(client_id, description, amount, due_date, status, notes, billing_stage, created_by)
    VALUES (z.client_id,
      left(coalesce(nullif(btrim(it->>'description'), ''), 'Acordo de renegociação · parcela ' || i || '/' || cnt), 200),
      round((it->>'amount')::numeric, 2), (it->>'due_date')::date, 'pending',
      'Acordo de renegociação (' || kind_label || ')', 'released', auth.uid());
    total := total + round((it->>'amount')::numeric, 2);
    n := n + 1;
  END LOOP;

  IF _contract_amount IS NOT NULL OR _plan_key IS NOT NULL THEN
    UPDATE public.finance_contracts
       SET amount = coalesce(_contract_amount, amount), plan_key = coalesce(_plan_key, plan_key)
     WHERE client_id = z.client_id AND status = 'active';
  END IF;

  INSERT INTO public.client_freeze_events(client_id, freeze_id, kind, text, amount, created_by)
  VALUES (z.client_id, z.id, 'agreement',
    left('Acordo (' || kind_label || '): ' || n || ' cobrança(s) nova(s) no total de R$ ' || to_char(total, 'FM999G990D00') ||
         ' · R$ ' || to_char(old_total, 'FM999G990D00') || ' cancelado(s) como renegociado' ||
         CASE WHEN _contract_amount IS NOT NULL THEN ' · mensalidade passa a R$ ' || to_char(_contract_amount, 'FM999G990D00') ELSE '' END ||
         CASE WHEN _plan_key IS NOT NULL THEN ' · plano ' || _plan_key ELSE '' END ||
         coalesce(' · ' || nullif(btrim(_note), ''), ''), 2000), total, auth.uid());
  PERFORM rsm_private.freeze_release(_freeze_id, 'renegotiated', coalesce(nullif(btrim(_note), ''), 'Renegociado'));
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.renegotiate_frozen_client(uuid, text, text, jsonb, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renegotiate_frozen_client(uuid, text, text, jsonb, numeric, text) TO authenticated;

-- Encerrar: chamado depois de registrar a saída (fluxo do Lote 15). Cobranças e posts voltam ao normal
-- para o aviso prévio seguir pelo fluxo de saída.
CREATE OR REPLACE FUNCTION public.close_frozen_client(_freeze_id uuid, _note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT rsm_private.freeze_can_manage() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
  PERFORM rsm_private.freeze_release(_freeze_id, 'closed', coalesce(nullif(btrim(_note), ''), 'Encerrado: seguiu para o fluxo de saída'));
END $$;
REVOKE ALL ON FUNCTION public.close_frozen_client(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_frozen_client(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.postpone_freeze_review(_freeze_id uuid, _new_date date, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE z public.client_freezes;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF NOT rsm_private.freeze_can_manage() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
  SELECT * INTO z FROM public.client_freezes WHERE id = _freeze_id;
  IF z.id IS NULL OR z.status <> 'open' THEN RAISE EXCEPTION 'Este congelamento já foi resolvido.'; END IF;
  IF _new_date IS NULL OR _new_date <= today THEN RAISE EXCEPTION 'A nova data precisa ser depois de hoje'; END IF;
  IF length(btrim(coalesce(_reason, ''))) < 3 THEN RAISE EXCEPTION 'Conte o motivo de adiar'; END IF;
  UPDATE public.client_freezes SET review_date = _new_date WHERE id = z.id;
  INSERT INTO public.client_freeze_events(client_id, freeze_id, kind, text, created_by)
  VALUES (z.client_id, z.id, 'postponed',
    left('Revisão adiada de ' || to_char(z.review_date, 'DD/MM') || ' para ' || to_char(_new_date, 'DD/MM/YYYY') || ' · ' || btrim(_reason), 2000),
    auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.postpone_freeze_review(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.postpone_freeze_review(uuid, date, text) TO authenticated;

-- 4. Rotina diária: aviso "Decidir sobre <cliente>" e mês fora do saldo --------------------------
CREATE OR REPLACE FUNCTION rsm_private.freeze_daily() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE z record; n int := 0;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  FOR z IN SELECT f.id FROM public.client_freezes f WHERE f.status = 'open' AND f.deliveries = 'pause' LOOP
    PERFORM rsm_private.freeze_apply_month(z.id);
  END LOOP;
  FOR z IN
    SELECT f.id, f.review_date, coalesce(c.trade_name, c.name) AS name FROM public.client_freezes f
    JOIN public.clients c ON c.id = f.client_id
    WHERE f.status = 'open' AND f.review_date <= today AND f.review_notified_for IS DISTINCT FROM f.review_date
  LOOP
    INSERT INTO public.notifications(user_id, title, body, link)
    SELECT DISTINCT ur.user_id, 'Decidir sobre ' || z.name,
           'Revisão do congelamento marcada para ' || to_char(z.review_date, 'DD/MM') || ': reativar, renegociar ou encerrar.', '/inicio'
      FROM public.user_roles ur WHERE ur.role = 'administrator';
    UPDATE public.client_freezes SET review_notified_for = z.review_date WHERE id = z.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION rsm_private.freeze_daily() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rsm-freeze-daily') THEN PERFORM cron.unschedule('rsm-freeze-daily'); END IF;
  -- 9h10 em Fortaleza (antes da rotina de cobrança das 9h15).
  PERFORM cron.schedule('rsm-freeze-daily', '10 12 * * *', 'select rsm_private.freeze_daily();');
END $$;

-- 5. Relatório (só admin): Clientes › Retenção -------------------------------------------------
CREATE OR REPLACE FUNCTION public.freeze_report(_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m0 date := date_trunc('month', _month)::date; m1 date := (date_trunc('month', _month) + interval '1 month')::date;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN RAISE EXCEPTION 'Só administrador' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'month', m0,
    'frozen_in_month', (SELECT count(*) FROM public.client_freezes WHERE started_on >= m0 AND started_on < m1),
    'open_now', (SELECT count(*) FROM public.client_freezes WHERE status = 'open'),
    'avg_days', (SELECT round(avg(ended_on - started_on), 1) FROM public.client_freezes WHERE ended_on >= m0 AND ended_on < m1),
    'reactivated', (SELECT count(*) FROM public.client_freezes WHERE status = 'reactivated' AND ended_on >= m0 AND ended_on < m1),
    'renegotiated', (SELECT count(*) FROM public.client_freezes WHERE status = 'renegotiated' AND ended_on >= m0 AND ended_on < m1),
    'closed', (SELECT count(*) FROM public.client_freezes WHERE status = 'closed' AND ended_on >= m0 AND ended_on < m1),
    'in_negotiation', (SELECT coalesce(sum(amount), 0) FROM public.finance_charges WHERE status = 'negotiation'),
    'freezes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'client_id', f.client_id, 'name', coalesce(c.trade_name, c.name), 'reason', f.reason, 'reason_text', f.reason_text,
        'deliveries', f.deliveries, 'status', f.status, 'started_on', f.started_on, 'ended_on', f.ended_on,
        'review_date', f.review_date, 'days', coalesce(f.ended_on, today) - f.started_on,
        'in_negotiation', (SELECT coalesce(sum(fc.amount), 0) FROM public.finance_charges fc WHERE fc.client_id = f.client_id AND fc.status = 'negotiation'))
        ORDER BY f.started_on DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.client_freezes ORDER BY started_on DESC LIMIT 60) f JOIN public.clients c ON c.id = f.client_id));
END $$;
REVOKE ALL ON FUNCTION public.freeze_report(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.freeze_report(date) TO authenticated;

-- 6. Rotinas que passam a respeitar o congelamento (cópias das versões dos Lotes 12, 13 e 14 com 1 condição a mais) ----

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
        AND NOT rsm_private.is_frozen(cl.id)  -- Lote 15c: congelado não gera cobrança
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
        AND NOT rsm_private.is_frozen(cl.id)  -- Lote 15c: congelado não gera cobrança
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
      AND NOT rsm_private.is_frozen(cl.id)  -- Lote 15c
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
      AND NOT rsm_private.is_frozen(fc.client_id)  -- Lote 15c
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
      AND NOT rsm_private.is_frozen(cl.id)  -- Lote 15c: nenhum lembrete para congelado
      AND nullif(btrim(cl.email), '') IS NOT NULL
      AND coalesce(ct.reminders_enabled, NOT EXISTS (
            SELECT 1 FROM public.finance_contracts c2 WHERE c2.client_id = fc.client_id AND NOT c2.reminders_enabled AND c2.status = 'active'))
  ) q
  WHERE NOT EXISTS (SELECT 1 FROM public.finance_charge_reminders x WHERE x.charge_id = q.id AND x.kind = q.kind AND x.channel = 'email');
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION rsm_private.generate_monthly_reports(_month date DEFAULT NULL, _include_internal boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := coalesce(date_trunc('month', _month)::date,
                           (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') - interval '1 month')::date);
        c record; n int := 0; label text;
BEGIN
  FOR c IN SELECT id FROM public.clients
            WHERE status = 'active' AND NOT coalesce(churned, false) AND (_include_internal OR NOT coalesce(is_internal, false))
              AND NOT rsm_private.is_frozen(id)  -- Lote 15c: relatório automático pausado
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.client_reports WHERE client_id = c.id AND report_month = m) THEN
      INSERT INTO public.client_reports(client_id, report_month, data) VALUES (c.id, m, rsm_private.report_snapshot(c.id, m));
      n := n + 1;
    END IF;
  END LOOP;
  IF n > 0 THEN
    label := (ARRAY['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month FROM m)::int];
    INSERT INTO public.notifications(user_id, title, body, link)
    SELECT DISTINCT ur.user_id, n || CASE WHEN n = 1 THEN ' relatório de ' ELSE ' relatórios de ' END || label || ' pronto' || CASE WHEN n = 1 THEN '' ELSE 's' END || ' para revisar',
           'Os rascunhos estão em Relatórios › Relatório mensal. Nada foi enviado ao cliente.', '/relatorios/mensal'
      FROM public.user_roles ur WHERE ur.role IN ('administrator','team');
  END IF;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.profit_report(_month date, _months integer DEFAULT 3) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  last_m date := date_trunc('month', _month)::date;
  first_m date := (date_trunc('month', _month) - make_interval(months => greatest(1, least(_months, 12)) - 1))::date;
  out jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN
    RAISE EXCEPTION 'Só administrador vê lucro e custos' USING ERRCODE = '42501';
  END IF;
  WITH months AS (SELECT generate_series(first_m, last_m, interval '1 month')::date AS m),
  rates AS (SELECT user_id, rsm_private.hourly_cost(tc) AS rate, name FROM public.team_costs tc WHERE user_id IS NOT NULL),
  entries AS (
    SELECT date_trunc('month', e.entry_date)::date AS m, e.client_id, e.user_id, e.activity, e.minutes,
           e.minutes / 60.0 * coalesce(r.rate, 0) AS cost, r.rate IS NULL AS no_rate
    FROM public.time_entries e LEFT JOIN rates r ON r.user_id = e.user_id
    WHERE e.entry_date >= first_m AND e.entry_date < (last_m + interval '1 month')::date),
  cl AS (SELECT id, coalesce(trade_name, name) AS name, coalesce(is_internal, false) AS internal,
                (status = 'active' AND NOT churned) AS active, rsm_private.client_planned_hours(id) AS planned
         FROM public.clients),
  rev AS (SELECT coalesce(competence, date_trunc('month', due_date)::date) AS m, client_id,
                 sum(coalesce(amount_received, amount)) AS revenue
          FROM public.finance_charges WHERE status = 'paid'
            AND coalesce(competence, date_trunc('month', due_date)::date) BETWEEN first_m AND last_m
          GROUP BY 1, 2),
  dir AS (SELECT month AS m, client_id, sum(amount) AS direct FROM public.client_costs
          WHERE month BETWEEN first_m AND last_m GROUP BY 1, 2),
  fix AS (SELECT mo.m, coalesce(sum(f.amount), 0) AS fixed FROM months mo
          LEFT JOIN public.agency_fixed_costs f ON f.start_month <= mo.m AND (f.end_month IS NULL OR f.end_month >= mo.m)
          GROUP BY mo.m),
  hrs AS (SELECT m, client_id, sum(minutes) / 60.0 AS hours, sum(cost) AS hour_cost, bool_or(no_rate) AS no_rate
          FROM entries WHERE client_id IS NOT NULL GROUP BY 1, 2),
  -- Lote 15c: horas lançadas enquanto o cliente estava congelado com entregas continuando.
  neg AS (SELECT date_trunc('month', e.entry_date)::date AS m, e.client_id, sum(e.minutes) / 60.0 AS neg_hours
          FROM public.time_entries e JOIN public.client_freezes z ON z.client_id = e.client_id AND z.deliveries = 'continue'
           AND e.entry_date >= z.started_on AND e.entry_date <= coalesce(z.ended_on, (now() AT TIME ZONE 'America/Fortaleza')::date)
          WHERE e.entry_date >= first_m AND e.entry_date < (last_m + interval '1 month')::date GROUP BY 1, 2),
  base AS (
    SELECT mo.m, c.id AS client_id, c.name, c.internal, c.planned,
           coalesce(h.hours, 0) AS hours, coalesce(h.hour_cost, 0) AS hour_cost, coalesce(h.no_rate, false) AS no_rate,
           coalesce(r.revenue, 0) AS revenue, coalesce(d.direct, 0) AS direct, c.active,
           coalesce(ng.neg_hours, 0) AS neg_hours
    FROM months mo CROSS JOIN cl c
    LEFT JOIN hrs h ON h.m = mo.m AND h.client_id = c.id
    LEFT JOIN neg ng ON ng.m = mo.m AND ng.client_id = c.id
    LEFT JOIN rev r ON r.m = mo.m AND r.client_id = c.id
    LEFT JOIN dir d ON d.m = mo.m AND d.client_id = c.id
    WHERE c.active OR h.hours IS NOT NULL OR r.revenue IS NOT NULL OR d.direct IS NOT NULL),
  alloc AS (
    SELECT b.*, f.fixed,
      sum(b.hours) FILTER (WHERE NOT b.internal AND b.active) OVER (PARTITION BY b.m) AS tot_hours,
      count(*) FILTER (WHERE NOT b.internal AND b.active) OVER (PARTITION BY b.m) AS n_active
    FROM base b JOIN fix f ON f.m = b.m),
  crow AS (
    SELECT a.*, CASE WHEN a.internal OR NOT a.active THEN 0
                     WHEN coalesce(a.tot_hours, 0) > 0 THEN a.fixed * a.hours / a.tot_hours
                     ELSE a.fixed / nullif(a.n_active, 0) END AS fixed_share
    FROM alloc a),
  agency AS (
    SELECT mo.m,
      (SELECT coalesce(sum(minutes), 0) / 60.0 FROM entries e WHERE e.m = mo.m) AS total_hours,
      (SELECT coalesce(sum(minutes), 0) / 60.0 FROM entries e LEFT JOIN cl ON cl.id = e.client_id
        WHERE e.m = mo.m AND e.client_id IS NOT NULL AND NOT coalesce(cl.internal, false) AND e.activity <> 'internal') AS billable_hours,
      (SELECT coalesce(sum(cost), 0) FROM entries e WHERE e.m = mo.m) AS total_hour_cost,
      (SELECT coalesce(sum(revenue), 0) FROM rev WHERE rev.m = mo.m) AS revenue,
      (SELECT coalesce(sum(direct), 0) FROM dir WHERE dir.m = mo.m) AS direct,
      (SELECT fixed FROM fix WHERE fix.m = mo.m) AS fixed
    FROM months mo)
  SELECT jsonb_build_object(
    'first_month', first_m, 'last_month', last_m,
    'margin_alert_pct', (SELECT margin_alert_pct FROM public.profit_settings WHERE id = 1),
    'missing_rates', (SELECT coalesce(jsonb_agg(DISTINCT p.name), '[]'::jsonb) FROM entries e JOIN public.profiles p ON p.id = e.user_id WHERE e.no_rate),
    'clients', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'month', m, 'client_id', client_id, 'name', name, 'internal', internal, 'active', active,
        'hours', round(hours, 2), 'negotiation_hours', round(neg_hours, 2), 'planned_hours', planned, 'revenue', round(revenue, 2), 'hour_cost', round(hour_cost, 2),
        'direct', round(direct, 2), 'fixed_share', round(fixed_share, 2), 'no_rate', no_rate,
        'profit', round(revenue - hour_cost - direct - fixed_share, 2),
        'margin', CASE WHEN revenue > 0 THEN round((revenue - hour_cost - direct - fixed_share) / revenue * 100, 1) END)
        ORDER BY m, name), '[]'::jsonb) FROM crow),
    'agency', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'month', m, 'revenue', round(revenue, 2), 'hour_cost', round(total_hour_cost, 2), 'direct', round(direct, 2),
        'fixed', round(fixed, 2), 'profit', round(revenue - total_hour_cost - direct - fixed, 2),
        'margin', CASE WHEN revenue > 0 THEN round((revenue - total_hour_cost - direct - fixed) / revenue * 100, 1) END,
        'total_hours', round(total_hours, 2), 'billable_hours', round(billable_hours, 2),
        'internal_hours', round(total_hours - billable_hours, 2),
        'utilization', CASE WHEN total_hours > 0 THEN round(billable_hours / total_hours * 100, 1) END,
        'avg_hour_cost', CASE WHEN total_hours > 0 THEN round(total_hour_cost / total_hours, 2) END) ORDER BY m), '[]'::jsonb) FROM agency))
  INTO out;
  RETURN out;
END $$;
