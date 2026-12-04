-- Lote 14 · Horas e lucro por cliente (Fase 2)
-- Custos (pessoas, custos diretos, custos fixos, margem) só para administrador.
-- Horas: cada pessoa registra e corrige as próprias; administrador vê todas.

-- 0. Atividades -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.time_activity_valid(_a text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT _a IN ('planning','copy','design','video','recording','review','meeting','support','traffic','report','internal');
$$;

-- 1. Custo de cada pessoa (equipe, dona da agência, freelancers) ---------------------
CREATE TABLE IF NOT EXISTS public.team_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  kind text NOT NULL DEFAULT 'staff' CHECK (kind IN ('staff','owner','freelancer')),
  cost_mode text NOT NULL DEFAULT 'hourly' CHECK (cost_mode IN ('hourly','monthly','per_delivery')),
  hourly_rate numeric(12,2) CHECK (hourly_rate IS NULL OR hourly_rate >= 0),
  monthly_amount numeric(12,2) CHECK (monthly_amount IS NULL OR monthly_amount >= 0),
  monthly_hours numeric(6,1) CHECK (monthly_hours IS NULL OR monthly_hours > 0),
  delivery_rate numeric(12,2) CHECK (delivery_rate IS NULL OR delivery_rate >= 0),
  active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.team_costs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_costs TO authenticated;
DROP POLICY IF EXISTS team_costs_admin ON public.team_costs;
CREATE POLICY team_costs_admin ON public.team_costs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

-- Custo/hora efetivo (informado ou mensal ÷ horas).
CREATE OR REPLACE FUNCTION rsm_private.hourly_cost(c public.team_costs) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE c.cost_mode
    WHEN 'hourly' THEN coalesce(c.hourly_rate, 0)
    WHEN 'monthly' THEN round(coalesce(c.monthly_amount, 0) / nullif(c.monthly_hours, 0), 2)
    ELSE coalesce(c.hourly_rate, 0) END;
$$;

-- 2. Horas ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.time_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  activity text NOT NULL CHECK (public.time_activity_valid(activity)),
  entry_date date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Fortaleza')::date,
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 960),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('timer','manual')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (activity = 'internal' OR client_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS time_entries_user_date ON public.time_entries(user_id, entry_date);
CREATE INDEX IF NOT EXISTS time_entries_client_date ON public.time_entries(client_id, entry_date);
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.time_entries TO authenticated;
DROP POLICY IF EXISTS time_entries_read ON public.time_entries;
CREATE POLICY time_entries_read ON public.time_entries FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'administrator'));
DROP POLICY IF EXISTS time_entries_write_own ON public.time_entries;
CREATE POLICY time_entries_write_own ON public.time_entries FOR ALL TO authenticated
  USING ((user_id = auth.uid() AND (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')))
         OR public.has_role(auth.uid(), 'administrator'))
  WITH CHECK ((user_id = auth.uid() AND (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')))
         OR public.has_role(auth.uid(), 'administrator'));
CREATE OR REPLACE FUNCTION rsm_private.touch_time_entry() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS touch_time_entry ON public.time_entries;
CREATE TRIGGER touch_time_entry BEFORE UPDATE ON public.time_entries FOR EACH ROW EXECUTE FUNCTION rsm_private.touch_time_entry();

-- Timer em andamento (um por pessoa).
CREATE TABLE IF NOT EXISTS public.time_timers (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  activity text NOT NULL CHECK (public.time_activity_valid(activity)),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  label text NOT NULL DEFAULT '' CHECK (length(label) <= 200)
);
ALTER TABLE public.time_timers ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.time_timers TO authenticated;
DROP POLICY IF EXISTS time_timers_own ON public.time_timers;
CREATE POLICY time_timers_own ON public.time_timers FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Para o timer e grava as horas (ligadas ao cliente, à atividade e à tarefa/post).
CREATE OR REPLACE FUNCTION public.stop_time_timer() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t public.time_timers; mins int; eid uuid;
BEGIN
  SELECT * INTO t FROM public.time_timers WHERE user_id = auth.uid() FOR UPDATE;
  IF t.user_id IS NULL THEN RETURN NULL; END IF;
  mins := greatest(1, least(960, ceil(extract(epoch FROM now() - t.started_at) / 60)::int));
  INSERT INTO public.time_entries(user_id, client_id, activity, entry_date, minutes, task_id, post_id, source, note)
  VALUES (t.user_id, t.client_id, CASE WHEN t.client_id IS NULL THEN 'internal' ELSE t.activity END,
          (t.started_at AT TIME ZONE 'America/Fortaleza')::date, mins, t.task_id, t.post_id, 'timer', left(t.label, 300))
  RETURNING id INTO eid;
  DELETE FROM public.time_timers WHERE user_id = t.user_id;
  RETURN jsonb_build_object('entry_id', eid, 'minutes', mins);
END $$;
REVOKE ALL ON FUNCTION public.stop_time_timer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stop_time_timer() TO authenticated;

CREATE OR REPLACE FUNCTION public.start_time_timer(_client_id uuid, _activity text, _task_id uuid DEFAULT NULL,
  _post_id uuid DEFAULT NULL, _label text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE stopped jsonb;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')) THEN
    RAISE EXCEPTION 'Só a equipe registra horas' USING ERRCODE = '42501';
  END IF;
  IF NOT public.time_activity_valid(_activity) THEN RAISE EXCEPTION 'Atividade inválida'; END IF;
  stopped := public.stop_time_timer();
  INSERT INTO public.time_timers(user_id, client_id, activity, task_id, post_id, label)
  VALUES (auth.uid(), _client_id, CASE WHEN _client_id IS NULL THEN 'internal' ELSE _activity END, _task_id, _post_id, left(coalesce(_label, ''), 200));
  RETURN jsonb_build_object('stopped', stopped);
END $$;
REVOKE ALL ON FUNCTION public.start_time_timer(uuid, text, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_time_timer(uuid, text, uuid, uuid, text) TO authenticated;

-- Preferência do lembrete das 18h.
CREATE TABLE IF NOT EXISTS public.time_prefs (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.time_prefs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.time_prefs TO authenticated;
DROP POLICY IF EXISTS time_prefs_own ON public.time_prefs;
CREATE POLICY time_prefs_own ON public.time_prefs FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 3. Horas previstas ------------------------------------------------------------------
ALTER TABLE public.finance_plans ADD COLUMN IF NOT EXISTS hours_per_month numeric(6,1) CHECK (hours_per_month IS NULL OR hours_per_month >= 0);
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS planned_hours_month numeric(6,1) CHECK (planned_hours_month IS NULL OR planned_hours_month >= 0);

-- Horas previstas do cliente: a do cliente, senão a do plano do contrato ativo.
CREATE OR REPLACE FUNCTION rsm_private.client_planned_hours(_client_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT planned_hours_month FROM public.clients WHERE id = _client_id),
    (SELECT p.hours_per_month FROM public.finance_contracts ct JOIN public.finance_plans p ON p.key = ct.plan_key
      WHERE ct.client_id = _client_id AND ct.status = 'active' ORDER BY ct.start_date DESC NULLS LAST LIMIT 1));
$$;

-- Horas usadas × previstas do cliente no mês (sem valores em dinheiro: a equipe também vê).
CREATE OR REPLACE FUNCTION public.client_hours_summary(_client_id uuid, _month date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := date_trunc('month', coalesce(_month, (now() AT TIME ZONE 'America/Fortaleza')::date))::date; used numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')) THEN
    RAISE EXCEPTION 'Área da equipe' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(sum(minutes), 0) / 60.0 INTO used FROM public.time_entries
   WHERE client_id = _client_id AND entry_date >= m AND entry_date < (m + interval '1 month')::date;
  RETURN jsonb_build_object('month', m, 'used_hours', round(used, 2), 'planned_hours', rsm_private.client_planned_hours(_client_id),
    'by_activity', (SELECT coalesce(jsonb_object_agg(activity, h), '{}'::jsonb) FROM (
       SELECT activity, round(sum(minutes) / 60.0, 2) h FROM public.time_entries
        WHERE client_id = _client_id AND entry_date >= m AND entry_date < (m + interval '1 month')::date GROUP BY activity) x));
END $$;
REVOKE ALL ON FUNCTION public.client_hours_summary(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_hours_summary(uuid, date) TO authenticated;

-- Alerta de 70% (antes do dia 20) e de 100% das horas previstas: uma vez por mês, para administradores.
CREATE TABLE IF NOT EXISTS public.client_hour_alerts (
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month date NOT NULL,
  level integer NOT NULL CHECK (level IN (70, 100)),
  used_hours numeric(8,2) NOT NULL,
  planned_hours numeric(8,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, month, level)
);
ALTER TABLE public.client_hour_alerts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.client_hour_alerts TO authenticated;
DROP POLICY IF EXISTS client_hour_alerts_admin ON public.client_hour_alerts;
CREATE POLICY client_hour_alerts_admin ON public.client_hour_alerts FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'administrator'));

CREATE OR REPLACE FUNCTION rsm_private.check_hour_alerts(_client_id uuid, _date date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := date_trunc('month', _date)::date; planned numeric; used numeric; lvl int; cname text; adm record; inserted int;
  today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  IF _client_id IS NULL THEN RETURN; END IF;
  planned := rsm_private.client_planned_hours(_client_id);
  IF planned IS NULL OR planned <= 0 THEN RETURN; END IF;
  SELECT coalesce(sum(minutes), 0) / 60.0 INTO used FROM public.time_entries
   WHERE client_id = _client_id AND entry_date >= m AND entry_date < (m + interval '1 month')::date;
  SELECT coalesce(trade_name, name) INTO cname FROM public.clients WHERE id = _client_id;
  lvl := CASE WHEN used >= planned THEN 100
              WHEN used >= planned * 0.7 AND m = date_trunc('month', today)::date AND extract(day FROM today) < 20 THEN 70 END;
  IF lvl IS NULL THEN RETURN; END IF;
  INSERT INTO public.client_hour_alerts(client_id, month, level, used_hours, planned_hours)
  VALUES (_client_id, m, lvl, round(used, 2), planned) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN RETURN; END IF;
  FOR adm IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'administrator' LOOP
    INSERT INTO public.notifications(user_id, title, body, link)
    VALUES (adm.user_id,
      CASE lvl WHEN 100 THEN cname || ' passou das horas previstas' ELSE cname || ' já usou 70% das horas do mês' END,
      replace(to_char(round(used, 1), 'FM9990.0'), '.', ',') || ' h de ' || replace(to_char(planned, 'FM9990.0'), '.', ',')
        || ' h previstas em ' || to_char(m, 'MM/YYYY') || '.',
      '/financeiro/lucro');
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION rsm_private.check_hour_alerts(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.time_entry_alerts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM rsm_private.check_hour_alerts(NEW.client_id, NEW.entry_date);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.time_entry_alerts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS time_entry_alerts ON public.time_entries;
CREATE TRIGGER time_entry_alerts AFTER INSERT OR UPDATE OF minutes, client_id, entry_date ON public.time_entries
FOR EACH ROW EXECUTE FUNCTION rsm_private.time_entry_alerts();

-- Lembrete das 18h (segunda a sexta) para quem não lançou horas no dia.
CREATE OR REPLACE FUNCTION rsm_private.time_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE today date := (now() AT TIME ZONE 'America/Fortaleza')::date; u record; n int := 0;
BEGIN
  IF extract(isodow FROM today) > 5 THEN RETURN 0; END IF;
  FOR u IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator', 'team')
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.time_prefs p WHERE p.user_id = u.user_id AND NOT p.reminder_enabled);
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.time_entries e WHERE e.user_id = u.user_id AND e.entry_date = today);
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.time_timers t WHERE t.user_id = u.user_id);
    INSERT INTO public.notifications(user_id, title, body, link)
    VALUES (u.user_id, 'Você ainda não lançou horas hoje', 'Leva 10 segundos: use "Lançar horas" no topo. Dá para desligar este lembrete em Minhas horas.', '/tarefas/horas');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION rsm_private.time_reminders() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rsm-time-reminders') THEN PERFORM cron.unschedule('rsm-time-reminders'); END IF;
  PERFORM cron.schedule('rsm-time-reminders', '0 21 * * 1-5', 'select rsm_private.time_reminders();');
END $$;

-- 4. Custos diretos e custos fixos ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('freelancer','stock','tool','other')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 200),
  freelancer_id uuid REFERENCES public.team_costs(id) ON DELETE SET NULL,
  quantity numeric(8,2),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS client_costs_month ON public.client_costs(month, client_id);
ALTER TABLE public.client_costs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_costs TO authenticated;
DROP POLICY IF EXISTS client_costs_admin ON public.client_costs;
CREATE POLICY client_costs_admin ON public.client_costs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

CREATE TABLE IF NOT EXISTS public.agency_fixed_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 200),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  start_month date NOT NULL CHECK (extract(day FROM start_month) = 1),
  end_month date CHECK (end_month IS NULL OR extract(day FROM end_month) = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_month IS NULL OR end_month >= start_month)
);
ALTER TABLE public.agency_fixed_costs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_fixed_costs TO authenticated;
DROP POLICY IF EXISTS agency_fixed_costs_admin ON public.agency_fixed_costs;
CREATE POLICY agency_fixed_costs_admin ON public.agency_fixed_costs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

CREATE TABLE IF NOT EXISTS public.profit_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  margin_alert_pct numeric(5,1) NOT NULL DEFAULT 30 CHECK (margin_alert_pct BETWEEN 0 AND 100),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.profit_settings(id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.profit_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.profit_settings TO authenticated;
DROP POLICY IF EXISTS profit_settings_admin ON public.profit_settings;
CREATE POLICY profit_settings_admin ON public.profit_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator')) WITH CHECK (public.has_role(auth.uid(), 'administrator'));

-- 5. Lucro por cliente e relatório da agência (só administrador) --------------------------
-- Receita = mensalidades pagas da competência. Custo das horas = horas × custo/hora atual de cada pessoa.
-- Custos fixos do mês divididos entre os clientes ativos (sem o interno) pelas horas de cada um
-- (sem horas no mês, em partes iguais). Cliente interno aparece nas horas, fora do ranking.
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
  base AS (
    SELECT mo.m, c.id AS client_id, c.name, c.internal, c.planned,
           coalesce(h.hours, 0) AS hours, coalesce(h.hour_cost, 0) AS hour_cost, coalesce(h.no_rate, false) AS no_rate,
           coalesce(r.revenue, 0) AS revenue, coalesce(d.direct, 0) AS direct, c.active
    FROM months mo CROSS JOIN cl c
    LEFT JOIN hrs h ON h.m = mo.m AND h.client_id = c.id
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
        'hours', round(hours, 2), 'planned_hours', planned, 'revenue', round(revenue, 2), 'hour_cost', round(hour_cost, 2),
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
REVOKE ALL ON FUNCTION public.profit_report(date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profit_report(date, integer) TO authenticated;
