-- Lote 15 · Área Clientes: ficha 360°, entrada (onboarding) e saída de clientes.
-- Não altera dados existentes: só cria colunas novas (vazias) e tabelas novas.
-- Clientes atuais não entram em onboarding nem em saída sozinhos.

-- 1. Campos novos do cliente --------------------------------------------------------
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS next_step text CHECK (next_step IS NULL OR length(next_step) <= 140),
  ADD COLUMN IF NOT EXISTS next_step_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS instagram_handle text CHECK (instagram_handle IS NULL OR instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  ADD COLUMN IF NOT EXISTS onboarding_open boolean NOT NULL DEFAULT false;

-- 2. Contatos do cliente (decisor, aprovadores, financeiro) -----------------------------
CREATE TABLE IF NOT EXISTS public.client_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('decision', 'approver', 'finance', 'other')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 100),
  whatsapp text CHECK (whatsapp IS NULL OR length(whatsapp) <= 30),
  email text CHECK (email IS NULL OR length(email) <= 160),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS client_contacts_client ON public.client_contacts(client_id, role);
ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_contacts TO authenticated;
DROP POLICY IF EXISTS client_contacts_staff ON public.client_contacts;
CREATE POLICY client_contacts_staff ON public.client_contacts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- 3. Checklist de onboarding (marcações manuais; o resto a ficha confere sozinha) -------
CREATE TABLE IF NOT EXISTS public.client_onboarding_checklist (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '{}'::jsonb,
  welcome_sent_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.client_onboarding_checklist ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.client_onboarding_checklist TO authenticated;
DROP POLICY IF EXISTS client_onboarding_checklist_staff ON public.client_onboarding_checklist;
CREATE POLICY client_onboarding_checklist_staff ON public.client_onboarding_checklist FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- 4. Saída do cliente ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_exits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  requested_on date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('price', 'results', 'internal_change', 'service', 'other')),
  reason_text text NOT NULL DEFAULT '' CHECK (length(reason_text) <= 500),
  try_revert boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'closed', 'reverted')),
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  farewell_sent_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid(),
  CHECK (end_date >= requested_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS client_exits_one_open ON public.client_exits(client_id) WHERE status = 'in_progress';
ALTER TABLE public.client_exits ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.client_exits TO authenticated;
DROP POLICY IF EXISTS client_exits_staff ON public.client_exits;
CREATE POLICY client_exits_staff ON public.client_exits FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- 5. Textos das mensagens de boas-vindas e despedida ---------------------------------------
CREATE TABLE IF NOT EXISTS public.client_lifecycle_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  welcome_message text NOT NULL,
  farewell_message text NOT NULL,
  notice_days integer NOT NULL DEFAULT 30 CHECK (notice_days BETWEEN 0 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.client_lifecycle_settings(id, welcome_message, farewell_message) VALUES (1,
'Oi, {nome}! Que alegria ter você por aqui 💜✨
Para começarmos, preciso de 3 coisas até sexta-feira: o briefing ({link}), seus acessos e sua logo/cores.
Os conteúdos do mês vão chegar sempre por um link, onde você aprova ou pede ajuste com um toque.
Qualquer dúvida, é só me chamar aqui!
Obrigada',
'Oi, {nome}! Foi muito bom cuidar do seu Instagram 💜✨
Até {data_final} sigo com as publicações combinadas, e te envio o relatório final até lá.
Se um dia quiser retomar, é só me chamar.
Obrigada pela confiança!')
ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.client_lifecycle_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.client_lifecycle_settings TO authenticated;
DROP POLICY IF EXISTS client_lifecycle_settings_staff ON public.client_lifecycle_settings;
CREATE POLICY client_lifecycle_settings_staff ON public.client_lifecycle_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

-- 6. Encerramento na data final -------------------------------------------------------------
-- Marca o cliente como encerrado (mesmos campos que o card de churn já usava). Os gatilhos que
-- já existem pausam a cobrança; portal, links de aprovação e relatório automático já ignoram
-- clientes encerrados. Histórico preservado.
CREATE OR REPLACE FUNCTION rsm_private.close_client_exit(_exit_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e public.client_exits;
BEGIN
  SELECT * INTO e FROM public.client_exits WHERE id = _exit_id FOR UPDATE;
  IF e.id IS NULL OR e.status <> 'in_progress' THEN RETURN; END IF;
  UPDATE public.clients
     SET churned = true, status = 'inactive', churn_date = e.end_date,
         churn_reason = CASE e.reason WHEN 'price' THEN 'Preço' WHEN 'results' THEN 'Resultado'
                          WHEN 'internal_change' THEN 'Mudança interna' WHEN 'service' THEN 'Atendimento' ELSE 'Outro' END,
         churn_notes = nullif(e.reason_text, ''),
         onboarding_open = false
   WHERE id = e.client_id;
  UPDATE public.client_exits
     SET status = 'closed', closed_at = now(), checklist = checklist || '{"portal_off": true}'::jsonb
   WHERE id = e.id;
  INSERT INTO public.client_timeline(client_id, event_type, title, detail, visibility, actor_id)
  VALUES (e.client_id, 'client_closed', 'Contrato encerrado', 'Encerrado na data final ' || to_char(e.end_date, 'DD/MM/YYYY'), 'internal', auth.uid());
END $$;
REVOKE ALL ON FUNCTION rsm_private.close_client_exit(uuid) FROM PUBLIC, anon, authenticated;

-- Rotina diária: fecha as saídas cuja data final já passou.
CREATE OR REPLACE FUNCTION rsm_private.close_due_exits() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; n int := 0; today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
BEGIN
  FOR r IN SELECT id FROM public.client_exits WHERE status = 'in_progress' AND end_date < today LOOP
    PERFORM rsm_private.close_client_exit(r.id);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION rsm_private.close_due_exits() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rsm-close-exits') THEN PERFORM cron.unschedule('rsm-close-exits'); END IF;
  -- 00h20 em Fortaleza.
  PERFORM cron.schedule('rsm-close-exits', '20 3 * * *', 'select rsm_private.close_due_exits();');
END $$;

-- Equipe pode encerrar na hora (ex.: aviso prévio dispensado) a saída que está aberta.
CREATE OR REPLACE FUNCTION public.close_client_exit_now(_exit_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team')) THEN
    RAISE EXCEPTION 'Área da equipe' USING ERRCODE = '42501';
  END IF;
  PERFORM rsm_private.close_client_exit(_exit_id);
END $$;
REVOKE ALL ON FUNCTION public.close_client_exit_now(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_client_exit_now(uuid) TO authenticated;

-- 7. Relatório de retenção (só administrador) ------------------------------------------------
CREATE OR REPLACE FUNCTION public.retention_exit_report() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN
    RAISE EXCEPTION 'Só administrador' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'by_reason', (SELECT coalesce(jsonb_object_agg(reason, n), '{}'::jsonb) FROM (
        SELECT reason, count(*) n FROM public.client_exits WHERE status IN ('closed', 'in_progress') GROUP BY reason) x),
    'exits', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'client_id', e.client_id, 'name', coalesce(c.trade_name, c.name), 'status', e.status,
        'reason', e.reason, 'reason_text', e.reason_text, 'requested_on', e.requested_on, 'end_date', e.end_date,
        'try_revert', e.try_revert, 'closed_at', e.closed_at) ORDER BY e.requested_on DESC), '[]'::jsonb)
      FROM public.client_exits e JOIN public.clients c ON c.id = e.client_id));
END $$;
REVOKE ALL ON FUNCTION public.retention_exit_report() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retention_exit_report() TO authenticated;
