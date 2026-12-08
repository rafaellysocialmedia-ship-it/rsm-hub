-- =====================================================================
-- Lote 16 · Papéis e permissões (Fase 2)
--   1. Modelo: papéis × áreas (nenhum / ver / editar), ajustes por pessoa,
--      "Ver todos os clientes", desativação, registro de atividades.
--   2. Clientes atribuídos: equipe do cliente + responsáveis da ficha.
--   3. Regras no banco: políticas RESTRITIVAS (somam-se às atuais) em todas
--      as tabelas que a equipe lê; funções do servidor com checagem.
--   4. Dados sensíveis só admin (financeiro, valores, motivos, acessos).
--   5. Ações críticas só admin.
-- Clientes (portal) e aprovador externo não mudam: as regras novas só se
-- aplicam a quem é "equipe" e não é administrador.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabelas do modelo
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_area_access (
  role_key text NOT NULL,
  area text NOT NULL CHECK (area IN ('inicio','clientes','conteudo','aprovacoes','tarefas','reunioes','resultados','relatorios','trafego','comercial','financeiro','retencao','acessos','configuracoes')),
  level smallint NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 2),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (role_key, area)
);

CREATE TABLE IF NOT EXISTS public.member_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  see_all_clients boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  deactivated_at timestamptz,
  deactivated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE IF NOT EXISTS public.member_area_overrides (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  area text NOT NULL CHECK (area IN ('inicio','clientes','conteudo','aprovacoes','tarefas','reunioes','resultados','relatorios','trafego','comercial','financeiro','retencao','acessos','configuracoes')),
  level smallint NOT NULL CHECK (level BETWEEN 0 AND 2),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (user_id, area)
);

CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  kind text NOT NULL CHECK (kind IN ('permission','vault','deletion','critical')),
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  client_id uuid,
  target_user_id uuid
);
CREATE INDEX IF NOT EXISTS activity_log_created_idx ON public.activity_log (created_at DESC);

-- motivo de saída sai da tabela de clientes (que a equipe lê) para uma tabela só admin
CREATE TABLE IF NOT EXISTS public.client_churn_private (
  client_id uuid PRIMARY KEY,
  churn_reason text,
  churn_notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_area_access, public.member_access, public.member_area_overrides, public.client_churn_private TO authenticated;
GRANT SELECT ON public.activity_log TO authenticated;
GRANT ALL ON public.role_area_access, public.member_access, public.member_area_overrides, public.activity_log, public.client_churn_private TO service_role;

ALTER TABLE public.role_area_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_area_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_churn_private ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin manages role matrix" ON public.role_area_access FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator')) WITH CHECK (public.has_role(auth.uid(),'administrator'));
CREATE POLICY "Admin manages member access" ON public.member_access FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator')) WITH CHECK (public.has_role(auth.uid(),'administrator'));
CREATE POLICY "Member reads own access" ON public.member_access FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admin manages overrides" ON public.member_area_overrides FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator')) WITH CHECK (public.has_role(auth.uid(),'administrator'));
CREATE POLICY "Member reads own overrides" ON public.member_area_overrides FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admin reads activity log" ON public.activity_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'administrator'));
CREATE POLICY "Admin manages churn details" ON public.client_churn_private FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator')) WITH CHECK (public.has_role(auth.uid(),'administrator'));

-- ---------------------------------------------------------------------
-- 2. Papéis (modelos) e matriz padrão
-- ---------------------------------------------------------------------
INSERT INTO public.app_roles (key, label, description, sector_key, is_system, legacy_role, sort_order)
VALUES ('freelancer','Freelancer','Só as tarefas e posts atribuídos a ele, sem a lista de clientes.','creative', true, 'team', 95)
ON CONFLICT (key) DO NOTHING;

UPDATE public.app_roles SET description = CASE key
  WHEN 'social_media' THEN 'Conteúdo, Tarefas, Clientes (sem Financeiro), Resultados e Relatórios (prepara o rascunho, não envia).'
  WHEN 'designer' THEN 'Só Conteúdo e Tarefas dos clientes atribuídos.'
  WHEN 'video_editor' THEN 'Só Conteúdo e Tarefas dos clientes atribuídos.'
  WHEN 'traffic_manager' THEN 'Tráfego, Resultados e Conteúdo (só leitura) dos clientes atribuídos.'
  WHEN 'support' THEN 'Clientes, Conteúdo (só leitura), Aprovações e Reuniões; envia links do portal.'
  ELSE description END
WHERE key IN ('social_media','designer','video_editor','traffic_manager','support');

INSERT INTO public.role_area_access (role_key, area, level)
SELECT r.key, a.area, COALESCE(m.level, CASE WHEN a.area = 'inicio' THEN 1 ELSE 0 END)
FROM public.app_roles r
CROSS JOIN (VALUES ('inicio'),('clientes'),('conteudo'),('aprovacoes'),('tarefas'),('reunioes'),('resultados'),('relatorios'),('trafego'),('comercial'),('financeiro'),('retencao'),('acessos'),('configuracoes')) a(area)
LEFT JOIN (VALUES
  ('social_media','clientes',2),('social_media','conteudo',2),('social_media','aprovacoes',2),('social_media','tarefas',2),('social_media','reunioes',1),('social_media','resultados',1),('social_media','relatorios',2),
  ('designer','conteudo',2),('designer','tarefas',2),
  ('video_editor','conteudo',2),('video_editor','tarefas',2),
  ('copywriter','conteudo',2),('copywriter','tarefas',2),
  ('traffic_manager','trafego',2),('traffic_manager','resultados',1),('traffic_manager','conteudo',1),
  ('support','clientes',2),('support','conteudo',1),('support','aprovacoes',2),('support','reunioes',2),
  ('freelancer','conteudo',2),('freelancer','tarefas',2),
  ('management','clientes',2),('management','conteudo',2),('management','aprovacoes',2),('management','tarefas',2),('management','reunioes',2),('management','resultados',2),('management','relatorios',2),('management','trafego',2),
  ('finance','clientes',1),('finance','financeiro',2),('finance','comercial',1),
  ('commercial','clientes',1),('commercial','comercial',2),('commercial','reunioes',2)
) m(role_key, area, level) ON m.role_key = r.key AND m.area = a.area
WHERE r.key <> 'administrator'
ON CONFLICT (role_key, area) DO NOTHING;

-- ---------------------------------------------------------------------
-- 3. Núcleo das regras (internas; recebem o usuário)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION rsm_private.member_active(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT m.active FROM public.member_access m WHERE m.user_id = _uid), true);
$$;

CREATE OR REPLACE FUNCTION rsm_private.is_freelancer(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_app_roles u WHERE u.user_id = _uid AND u.role_key = 'freelancer');
$$;

CREATE OR REPLACE FUNCTION rsm_private.area_level_of(_uid uuid, _area text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN _uid IS NULL THEN 0
    WHEN public.has_role(_uid,'administrator') THEN 2
    WHEN NOT public.has_role(_uid,'team') THEN 0
    WHEN NOT rsm_private.member_active(_uid) THEN 0
    ELSE COALESCE(
      (SELECT o.level::int FROM public.member_area_overrides o WHERE o.user_id = _uid AND o.area = _area),
      (SELECT max(r.level)::int FROM public.role_area_access r JOIN public.user_app_roles u ON u.role_key = r.role_key
        WHERE u.user_id = _uid AND r.area = _area),
      CASE WHEN _area = 'inicio' THEN 1 ELSE 0 END)
  END;
$$;

CREATE OR REPLACE FUNCTION rsm_private.sees_client_of(_uid uuid, _cid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN _uid IS NULL THEN false
    WHEN public.has_role(_uid,'administrator') THEN true
    WHEN NOT public.has_role(_uid,'team') THEN false
    WHEN NOT rsm_private.member_active(_uid) THEN false
    WHEN rsm_private.is_freelancer(_uid) THEN false
    WHEN _cid IS NULL THEN true
    WHEN COALESCE((SELECT m.see_all_clients FROM public.member_access m WHERE m.user_id = _uid), false) THEN true
    ELSE EXISTS (SELECT 1 FROM public.client_team_members t WHERE t.client_id = _cid AND t.user_id = _uid)
      OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id = _cid
                 AND _uid IN (c.account_manager_id, c.social_manager_id, c.traffic_manager_id))
  END;
$$;

CREATE OR REPLACE FUNCTION rsm_private.module_area(_module text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN _module LIKE 'finance%' THEN 'financeiro'
    WHEN _module LIKE 'commercial%' THEN 'comercial'
    WHEN _module LIKE 'retention%' THEN 'retencao'
    WHEN _module LIKE 'social.approvals%' THEN 'aprovacoes'
    WHEN _module LIKE 'social.analytics%' THEN 'resultados'
    WHEN _module LIKE 'social.reports%' THEN 'relatorios'
    WHEN _module LIKE 'social%' THEN 'conteudo'
    WHEN _module LIKE 'traffic%' THEN 'trafego'
    WHEN _module LIKE 'workspace.tasks%' THEN 'tarefas'
    WHEN _module LIKE 'workspace.meetings%' THEN 'reunioes'
    WHEN _module LIKE 'workspace.clients%' OR _module LIKE 'management.clients%' THEN 'clientes'
    WHEN _module LIKE 'workspace.vault%' THEN 'acessos'
    WHEN _module LIKE 'workspace.library%' THEN 'conteudo'
    WHEN _module LIKE 'workspace.profile%' THEN 'inicio'
    WHEN _module LIKE 'workspace.dashboard%' OR _module = 'workspace' OR _module LIKE 'academy%' THEN 'inicio'
    ELSE 'configuracoes'
  END;
$$;

REVOKE ALL ON FUNCTION rsm_private.member_active(uuid), rsm_private.is_freelancer(uuid),
  rsm_private.area_level_of(uuid, text), rsm_private.sees_client_of(uuid, uuid), rsm_private.module_area(text)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Portões usados pelas políticas (sempre sobre o usuário logado)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rsm_is_limited_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'team') AND NOT public.has_role(auth.uid(),'administrator');
$$;

CREATE OR REPLACE FUNCTION public.rsm_area_level(_area text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT rsm_private.area_level_of(auth.uid(), _area);
$$;

CREATE OR REPLACE FUNCTION public.rsm_sees_client(_cid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT rsm_private.sees_client_of(auth.uid(), _cid);
$$;

-- _areas: uma ou mais áreas separadas por "|" (vale a maior); _need: 1 ver, 2 editar, 3 só admin
CREATE OR REPLACE FUNCTION public.rsm_gate(_areas text, _cid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT public.rsm_is_limited_staff() THEN true
    WHEN _need >= 3 THEN false
    ELSE (SELECT max(rsm_private.area_level_of(auth.uid(), a)) FROM unnest(string_to_array(_areas,'|')) a) >= _need
         AND rsm_private.sees_client_of(auth.uid(), _cid)
  END;
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_client_row(_id uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT public.rsm_is_limited_staff() THEN true
    WHEN _need >= 3 THEN false
    WHEN NOT rsm_private.member_active(auth.uid()) THEN false
    WHEN _need = 1 THEN rsm_private.sees_client_of(auth.uid(), _id)
      OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.client_id = _id AND t.assignee_id = auth.uid())
    ELSE rsm_private.area_level_of(auth.uid(),'clientes') >= _need AND rsm_private.sees_client_of(auth.uid(), _id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_post(_areas text, _pid uuid, _cid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT public.rsm_is_limited_staff() THEN true
    WHEN _need >= 3 THEN false
    ELSE (SELECT max(rsm_private.area_level_of(auth.uid(), a)) FROM unnest(string_to_array(_areas,'|')) a) >= _need
     AND (rsm_private.sees_client_of(auth.uid(), _cid)
          OR (_pid IS NOT NULL AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.source_post_id = _pid AND t.assignee_id = auth.uid())))
  END;
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_post_id(_areas text, _pid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.rsm_gate_post(_areas, _pid, (SELECT p.client_id FROM public.posts p WHERE p.id = _pid), _need);
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_task(_aid uuid, _creator uuid, _cid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT public.rsm_is_limited_staff() THEN true
    WHEN _need >= 3 THEN false
    ELSE rsm_private.area_level_of(auth.uid(),'tarefas') >= _need
     AND (_aid = auth.uid() OR _creator = auth.uid() OR rsm_private.sees_client_of(auth.uid(), _cid))
  END;
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_task_id(_tid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT public.rsm_gate_task(t.assignee_id, t.created_by, t.client_id, _need) FROM public.tasks t WHERE t.id = _tid),
                  NOT public.rsm_is_limited_staff());
$$;

-- Acessos/senhas: precisa estar atribuído ao cliente E ter "Ver acessos"; acessos da agência só admin
CREATE OR REPLACE FUNCTION public.rsm_gate_vault(_cid uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT public.rsm_is_limited_staff() THEN true
    WHEN _need >= 3 OR _cid IS NULL THEN false
    ELSE rsm_private.area_level_of(auth.uid(),'acessos') >= _need AND rsm_private.sees_client_of(auth.uid(), _cid)
  END;
$$;

CREATE OR REPLACE FUNCTION public.rsm_gate_cred(_id uuid, _need integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN NOT public.rsm_is_limited_staff() THEN true
    ELSE COALESCE((SELECT public.rsm_gate_vault(v.client_id, _need) FROM public.vault_credentials v WHERE v.id = _id), false) END;
$$;

GRANT EXECUTE ON FUNCTION public.rsm_is_limited_staff(), public.rsm_area_level(text), public.rsm_sees_client(uuid),
  public.rsm_gate(text, uuid, integer), public.rsm_gate_client_row(uuid, integer), public.rsm_gate_post(text, uuid, uuid, integer),
  public.rsm_gate_post_id(text, uuid, integer), public.rsm_gate_task(uuid, uuid, uuid, integer), public.rsm_gate_task_id(uuid, integer),
  public.rsm_gate_vault(uuid, integer), public.rsm_gate_cred(uuid, integer)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 5. Permissões dinâmicas antigas passam a seguir a matriz por área
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_has_permission(_user_id uuid, _module text, _action text DEFAULT 'view')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    WHEN public.has_role(_user_id,'administrator') THEN true
    ELSE rsm_private.area_level_of(_user_id, rsm_private.module_area(_module)) >= CASE WHEN _action = 'view' THEN 1 ELSE 2 END
  END;
$$;

CREATE OR REPLACE FUNCTION public.my_permissions()
RETURNS TABLE(module_key text, action text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.module_key, p.action FROM public.app_permissions p
  WHERE public.user_has_permission(auth.uid(), p.module_key, p.action);
$$;

CREATE OR REPLACE FUNCTION public.can_create_calendar()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator')
    OR (public.has_role(auth.uid(),'team') AND rsm_private.area_level_of(auth.uid(),'conteudo') >= 2));
$$;
CREATE OR REPLACE FUNCTION public.can_edit_calendar()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator')
    OR (public.has_role(auth.uid(),'team') AND rsm_private.area_level_of(auth.uid(),'conteudo') >= 2));
$$;

-- relatórios: preparar rascunho exige "Relatórios: editar"; integrações do Instagram exigem Resultados ou Conteúdo
CREATE OR REPLACE FUNCTION rsm_private.report_is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator')
    OR (public.has_role(auth.uid(),'team') AND rsm_private.area_level_of(auth.uid(),'relatorios') >= 2));
$$;
CREATE OR REPLACE FUNCTION rsm_private.ig_is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator')
    OR (public.has_role(auth.uid(),'team') AND greatest(rsm_private.area_level_of(auth.uid(),'resultados'), rsm_private.area_level_of(auth.uid(),'conteudo')) >= 1));
$$;
-- congelar / reativar / renegociar / encerrar congelado: só admin (ação crítica)
CREATE OR REPLACE FUNCTION rsm_private.freeze_can_manage()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'administrator');
$$;

-- O que o usuário logado pode fazer (usado pelo menu e pelas telas)
CREATE OR REPLACE FUNCTION public.my_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'is_admin', public.has_role(auth.uid(),'administrator'),
    'is_staff', public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'),
    'active', rsm_private.member_active(auth.uid()),
    'freelancer', rsm_private.is_freelancer(auth.uid()),
    'see_all_clients', public.has_role(auth.uid(),'administrator')
        OR COALESCE((SELECT m.see_all_clients FROM public.member_access m WHERE m.user_id = auth.uid()), false),
    'roles', COALESCE((SELECT jsonb_agg(u.role_key) FROM public.user_app_roles u JOIN public.app_roles r ON r.key = u.role_key WHERE u.user_id = auth.uid()), '[]'::jsonb),
    'areas', (SELECT jsonb_object_agg(a, rsm_private.area_level_of(auth.uid(), a))
              FROM unnest(ARRAY['inicio','clientes','conteudo','aprovacoes','tarefas','reunioes','resultados','relatorios','trafego','comercial','financeiro','retencao','acessos','configuracoes']) a)
  );
$$;
GRANT EXECUTE ON FUNCTION public.my_access() TO authenticated;

-- ---------------------------------------------------------------------
-- 6. Políticas restritivas (somam às atuais; só afetam equipe não-admin)
-- ---------------------------------------------------------------------
DO $pol$
DECLARE
  r record; cmd text; expr text; need int;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- tabela, áreas, expressão do cliente, nível para escrever
    -- (financeiro e comercial valem para a agência inteira: quem tem a área liberada vê todos os clientes)
    ('approval_links','aprovacoes','client_id',3),
    ('approval_sends','aprovacoes','client_id',2),
    ('briefing_template','conteudo','NULL::uuid',2),
    ('briefings','conteudo','client_id',2),
    ('client_accounts','clientes','client_id',2),
    ('client_approvers','aprovacoes|clientes','client_id',2),
    ('client_baselines','resultados','client_id',2),
    ('client_contact_log','clientes','client_id',2),
    ('client_contacts','clientes','client_id',2),
    ('client_contracts','financeiro','NULL::uuid',2),
    ('client_digital_assets','clientes','client_id',2),
    ('client_exit_details','retencao','client_id',3),
    ('client_exits','retencao','client_id',3),
    ('client_freeze_months','retencao','NULL::uuid',3),
    ('client_freeze_posts','retencao','NULL::uuid',3),
    ('client_freezes','retencao','client_id',3),
    ('client_integrations','clientes','client_id',2),
    ('client_internal_messages','clientes','client_id',2),
    ('client_journey_events','clientes','client_id',2),
    ('client_lifecycle_settings','clientes|conteudo|tarefas','NULL::uuid',3),
    ('client_monthly_reports','relatorios','client_id',2),
    ('client_next_steps','clientes','client_id',2),
    ('client_onboarding_checklist','clientes','client_id',2),
    ('client_onboarding_steps','clientes','client_id',2),
    ('client_portal_settings','clientes','client_id',2),
    ('client_post_ledger','conteudo|clientes','client_id',2),
    ('client_report_drafts','relatorios','client_id',2),
    ('client_reports','relatorios','client_id',2),
    ('client_request_messages','clientes|conteudo','(SELECT q.client_id FROM public.client_requests q WHERE q.id = request_id)',2),
    ('client_requests','clientes|conteudo','client_id',2),
    ('client_retention_settings','retencao','client_id',3),
    ('client_section_visibility','clientes','client_id',3),
    ('client_services','financeiro','NULL::uuid',2),
    ('client_strategies','clientes|conteudo','client_id',2),
    ('client_team_members','clientes|conteudo|tarefas|trafego|aprovacoes|reunioes','client_id',3),
    ('client_timeline','clientes','client_id',2),
    ('commemorative_dates','conteudo','NULL::uuid',2),
    ('commercial_proposals','comercial','NULL::uuid',2),
    ('file_folders','conteudo|clientes','client_id',2),
    ('files','conteudo|clientes','client_id',2),
    ('finance_transactions','financeiro','NULL::uuid',2),
    ('instagram_account_daily','resultados|conteudo','client_id',2),
    ('instagram_connections','resultados|conteudo','client_id',2),
    ('instagram_connections_antiga','configuracoes','NULL::uuid',3),
    ('instagram_media','resultados|conteudo','client_id',2),
    ('landing_pages','trafego','client_id',2),
    ('meeting_recaps','reunioes','(SELECT m.client_id FROM public.meetings m WHERE m.id = meeting_id)',2),
    ('meetings','reunioes','client_id',2),
    ('pilot_decisions','aprovacoes','client_id',2),
    ('pilot_link_opens','aprovacoes','client_id',2),
    ('pilot_survey_responses','aprovacoes','client_id',2),
    ('retention_actions','retencao','client_id',2),
    ('traffic_campaigns','trafego','client_id',2),
    ('traffic_leads','trafego','client_id',2),
    ('traffic_metrics','trafego','(SELECT c.client_id FROM public.traffic_campaigns c WHERE c.id = campaign_id)',2)
  ) AS t(tbl, areas, cexpr, wneed)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL THEN CONTINUE; END IF;
    FOREACH cmd IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      need := CASE WHEN cmd = 'SELECT' THEN 1 ELSE r.wneed END;
      expr := format('public.rsm_gate(%L, %s, %s)', r.areas, r.cexpr, need);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'l16_' || lower(cmd), r.tbl);
      IF cmd = 'INSERT' THEN
        EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', 'l16_insert', r.tbl, expr);
      ELSIF cmd = 'UPDATE' THEN
        EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', 'l16_update', r.tbl, expr, expr);
      ELSE
        EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO authenticated USING (%s)', 'l16_' || lower(cmd), r.tbl, cmd, expr);
      END IF;
    END LOOP;
  END LOOP;

  -- tabelas de posts (pelo post; freelancer vê os posts das tarefas dele)
  FOR r IN SELECT * FROM (VALUES
    ('post_activity_log','conteudo|aprovacoes'),
    ('post_approvals','conteudo|aprovacoes'),
    ('post_comments','conteudo|aprovacoes'),
    ('post_files','conteudo|aprovacoes'),
    ('post_metrics','conteudo|resultados'),
    ('post_review_events','conteudo|aprovacoes'),
    ('post_schedule_events','conteudo|aprovacoes'),
    ('post_versions','conteudo|aprovacoes')
  ) AS t(tbl, areas)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL THEN CONTINUE; END IF;
    FOREACH cmd IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      expr := format('public.rsm_gate_post_id(%L, post_id, %s)', r.areas, CASE WHEN cmd = 'SELECT' THEN 1 ELSE 2 END);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'l16_' || lower(cmd), r.tbl);
      IF cmd = 'INSERT' THEN
        EXECUTE format('CREATE POLICY l16_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)', r.tbl, expr);
      ELSIF cmd = 'UPDATE' THEN
        EXECUTE format('CREATE POLICY l16_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', r.tbl, expr, expr);
      ELSE
        EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR %s TO authenticated USING (%s)', 'l16_' || lower(cmd), r.tbl, cmd, expr);
      END IF;
    END LOOP;
  END LOOP;

  -- tabelas de tarefas
  FOR r IN SELECT * FROM (VALUES ('task_checklist'),('task_comments'),('task_files')) AS t(tbl)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP POLICY IF EXISTS l16_select ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_insert ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_update ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_delete ON public.%I', r.tbl);
    EXECUTE format('CREATE POLICY l16_select ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_task_id(task_id, 1))', r.tbl);
    EXECUTE format('CREATE POLICY l16_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate_task_id(task_id, 2))', r.tbl);
    EXECUTE format('CREATE POLICY l16_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_task_id(task_id, 2)) WITH CHECK (public.rsm_gate_task_id(task_id, 2))', r.tbl);
    EXECUTE format('CREATE POLICY l16_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_task_id(task_id, 2))', r.tbl);
  END LOOP;

  -- acessos/senhas pelo cadastro da senha
  FOR r IN SELECT * FROM (VALUES ('vault_attachments'),('vault_credential_history')) AS t(tbl)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP POLICY IF EXISTS l16_select ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_insert ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_update ON public.%I', r.tbl);
    EXECUTE format('DROP POLICY IF EXISTS l16_delete ON public.%I', r.tbl);
    EXECUTE format('CREATE POLICY l16_select ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_cred(credential_id, 1))', r.tbl);
    EXECUTE format('CREATE POLICY l16_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate_cred(credential_id, 2))', r.tbl);
    EXECUTE format('CREATE POLICY l16_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_cred(credential_id, 2)) WITH CHECK (public.rsm_gate_cred(credential_id, 2))', r.tbl);
    EXECUTE format('CREATE POLICY l16_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_cred(credential_id, 2))', r.tbl);
  END LOOP;
END
$pol$;

-- clientes: a linha aparece para quem está atribuído; criar exige "Clientes: editar"
DROP POLICY IF EXISTS l16_select ON public.clients;
DROP POLICY IF EXISTS l16_insert ON public.clients;
DROP POLICY IF EXISTS l16_update ON public.clients;
DROP POLICY IF EXISTS l16_delete ON public.clients;
CREATE POLICY l16_select ON public.clients AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_client_row(id, 1));
CREATE POLICY l16_insert ON public.clients AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate('clientes', NULL::uuid, 2));
CREATE POLICY l16_update ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_client_row(id, 2)) WITH CHECK (public.rsm_gate_client_row(id, 2));
CREATE POLICY l16_delete ON public.clients AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_client_row(id, 3));

-- posts
DROP POLICY IF EXISTS l16_select ON public.posts;
DROP POLICY IF EXISTS l16_insert ON public.posts;
DROP POLICY IF EXISTS l16_update ON public.posts;
DROP POLICY IF EXISTS l16_delete ON public.posts;
CREATE POLICY l16_select ON public.posts AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_post('conteudo|aprovacoes', id, client_id, 1));
CREATE POLICY l16_insert ON public.posts AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate('conteudo', client_id, 2));
CREATE POLICY l16_update ON public.posts AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_post('conteudo', id, client_id, 2)) WITH CHECK (public.rsm_gate_post('conteudo', id, client_id, 2));
CREATE POLICY l16_delete ON public.posts AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_post('conteudo', id, client_id, 3));

-- tarefas
DROP POLICY IF EXISTS l16_select ON public.tasks;
DROP POLICY IF EXISTS l16_insert ON public.tasks;
DROP POLICY IF EXISTS l16_update ON public.tasks;
DROP POLICY IF EXISTS l16_delete ON public.tasks;
CREATE POLICY l16_select ON public.tasks AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_task(assignee_id, created_by, client_id, 1));
CREATE POLICY l16_insert ON public.tasks AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate_task(assignee_id, created_by, client_id, 2));
CREATE POLICY l16_update ON public.tasks AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_task(assignee_id, created_by, client_id, 2)) WITH CHECK (public.rsm_gate_task(assignee_id, created_by, client_id, 2));
CREATE POLICY l16_delete ON public.tasks AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_task(assignee_id, created_by, client_id, 2));

-- horas: cada um sempre vê as próprias; as dos outros só nos clientes atribuídos
DROP POLICY IF EXISTS l16_select ON public.time_entries;
CREATE POLICY l16_select ON public.time_entries AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT public.rsm_is_limited_staff() OR user_id = auth.uid() OR public.rsm_gate('tarefas', client_id, 1));

-- senhas
DROP POLICY IF EXISTS l16_select ON public.vault_credentials;
DROP POLICY IF EXISTS l16_insert ON public.vault_credentials;
DROP POLICY IF EXISTS l16_update ON public.vault_credentials;
DROP POLICY IF EXISTS l16_delete ON public.vault_credentials;
CREATE POLICY l16_select ON public.vault_credentials AS RESTRICTIVE FOR SELECT TO authenticated USING (public.rsm_gate_vault(client_id, 1));
CREATE POLICY l16_insert ON public.vault_credentials AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.rsm_gate_vault(client_id, 2));
CREATE POLICY l16_update ON public.vault_credentials AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.rsm_gate_vault(client_id, 2)) WITH CHECK (public.rsm_gate_vault(client_id, 2));
CREATE POLICY l16_delete ON public.vault_credentials AS RESTRICTIVE FOR DELETE TO authenticated USING (public.rsm_gate_vault(client_id, 2));

-- notificações que apontam para um cliente só aparecem para quem vê esse cliente
DROP POLICY IF EXISTS l16_select ON public.notifications;
CREATE POLICY l16_select ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT public.rsm_is_limited_staff() OR link IS NULL
    OR substring(link from '/clientes/([0-9a-f-]{36})') IS NULL
    OR public.rsm_sees_client(substring(link from '/clientes/([0-9a-f-]{36})')::uuid));

-- a lista de permissões por papel deixa de ser pública para clientes
DROP POLICY IF EXISTS l16_select ON public.app_role_permissions;
CREATE POLICY l16_select ON public.app_role_permissions AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

-- ---------------------------------------------------------------------
-- 7. Situação segura de saída/congelamento para a equipe (sem motivo)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW public.client_exits_safe AS
  SELECT e.id, e.client_id, e.requested_on, e.end_date,
         CASE WHEN public.rsm_area_level('retencao') >= 1 THEN e.reason ELSE '' END AS reason,
         CASE WHEN public.rsm_area_level('retencao') >= 1 THEN e.reason_text ELSE '' END AS reason_text,
         e.try_revert, e.status, e.checklist, e.farewell_sent_at, e.closed_at, e.created_at
  FROM public.client_exits e
  WHERE public.rsm_sees_client(e.client_id);

CREATE OR REPLACE VIEW public.client_freezes_safe AS
  SELECT f.id, f.client_id,
         CASE WHEN public.rsm_area_level('retencao') >= 1 THEN f.reason ELSE '' END AS reason,
         CASE WHEN public.rsm_area_level('retencao') >= 1 THEN f.reason_text ELSE '' END AS reason_text,
         f.review_date, f.deliveries, f.status, f.started_on, f.ended_on,
         CASE WHEN public.rsm_area_level('retencao') >= 1 THEN f.outcome_note ELSE '' END AS outcome_note,
         f.created_at
  FROM public.client_freezes f
  WHERE public.rsm_sees_client(f.client_id);

REVOKE ALL ON public.client_exits_safe, public.client_freezes_safe FROM anon;
GRANT SELECT ON public.client_exits_safe, public.client_freezes_safe TO authenticated;

-- ---------------------------------------------------------------------
-- 8. Motivo de saída sai da tabela de clientes
-- ---------------------------------------------------------------------
INSERT INTO public.client_churn_private (client_id, churn_reason, churn_notes)
SELECT id, churn_reason, churn_notes FROM public.clients
WHERE churn_reason IS NOT NULL OR churn_notes IS NOT NULL
ON CONFLICT (client_id) DO UPDATE SET churn_reason = EXCLUDED.churn_reason, churn_notes = EXCLUDED.churn_notes, updated_at = now();

CREATE OR REPLACE FUNCTION rsm_private.l16_clients_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- motivo e observação de saída ficam só na tabela privada
  IF (NEW.churn_reason IS NOT NULL AND NEW.churn_reason <> 'Registrado') OR NEW.churn_notes IS NOT NULL THEN
    INSERT INTO public.client_churn_private (client_id, churn_reason, churn_notes)
    VALUES (NEW.id, NULLIF(NEW.churn_reason, 'Registrado'), NEW.churn_notes)
    ON CONFLICT (client_id) DO UPDATE SET
      churn_reason = COALESCE(NULLIF(EXCLUDED.churn_reason, 'Registrado'), public.client_churn_private.churn_reason),
      churn_notes = COALESCE(EXCLUDED.churn_notes, public.client_churn_private.churn_notes),
      updated_at = now();
    NEW.churn_reason := CASE WHEN NEW.churn_reason IS NULL THEN NULL ELSE 'Registrado' END;
    NEW.churn_notes := NULL;
  END IF;
  -- ações críticas: plano, cotas, situação, encerramento e equipe responsável só o admin muda
  IF TG_OP = 'UPDATE' AND public.rsm_is_limited_staff() AND (
       NEW.plan IS DISTINCT FROM OLD.plan
    OR NEW.monthly_post_quota IS DISTINCT FROM OLD.monthly_post_quota
    OR NEW.format_quotas IS DISTINCT FROM OLD.format_quotas
    OR NEW.planned_hours_month IS DISTINCT FROM OLD.planned_hours_month
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.churned IS DISTINCT FROM OLD.churned
    OR NEW.churn_date IS DISTINCT FROM OLD.churn_date
    OR NEW.account_manager_id IS DISTINCT FROM OLD.account_manager_id
    OR NEW.social_manager_id IS DISTINCT FROM OLD.social_manager_id
    OR NEW.traffic_manager_id IS DISTINCT FROM OLD.traffic_manager_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    RAISE EXCEPTION 'Só o administrador pode mudar plano, cotas, situação, responsáveis ou login do cliente.' USING errcode = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION rsm_private.l16_clients_guard() FROM PUBLIC, anon, authenticated;

UPDATE public.clients SET churn_reason = CASE WHEN churn_reason IS NULL THEN NULL ELSE 'Registrado' END, churn_notes = NULL
WHERE (churn_reason IS NOT NULL AND churn_reason <> 'Registrado') OR churn_notes IS NOT NULL;

DROP TRIGGER IF EXISTS l16_clients_guard ON public.clients;
CREATE TRIGGER l16_clients_guard BEFORE INSERT OR UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION rsm_private.l16_clients_guard();

CREATE OR REPLACE FUNCTION rsm_private.l16_clients_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- quem não é admin e cria um cliente passa a fazer parte da equipe dele
    IF public.rsm_is_limited_staff() THEN
      INSERT INTO public.client_team_members (client_id, user_id, role_label, created_by)
      VALUES (NEW.id, auth.uid(), 'Criou o cliente', auth.uid()) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;
  DELETE FROM public.client_churn_private WHERE client_id = OLD.id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION rsm_private.l16_clients_after() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS l16_clients_after ON public.clients;
CREATE TRIGGER l16_clients_after AFTER INSERT OR DELETE ON public.clients
FOR EACH ROW EXECUTE FUNCTION rsm_private.l16_clients_after();

-- ---------------------------------------------------------------------
-- 9. Registro de atividades
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION rsm_private.person_name(_uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(NULLIF(btrim(p.name),''), u.email, 'Pessoa') FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = _uid;
$$;
CREATE OR REPLACE FUNCTION rsm_private.level_label(_l integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE _l WHEN 2 THEN 'Editar' WHEN 1 THEN 'Ver' ELSE 'Nenhum' END;
$$;
CREATE OR REPLACE FUNCTION rsm_private.client_name(_cid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(NULLIF(btrim(c.trade_name),''), c.name) FROM public.clients c WHERE c.id = _cid;
$$;
REVOKE ALL ON FUNCTION rsm_private.person_name(uuid), rsm_private.client_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.l16_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  t text; d text := ''; k text := 'permission'; cid uuid; target uuid;
BEGIN
  CASE TG_TABLE_NAME
  WHEN 'user_app_roles' THEN
    target := COALESCE(NEW.user_id, OLD.user_id);
    t := CASE WHEN TG_OP = 'DELETE' THEN 'Papel removido: ' ELSE 'Papel atribuído: ' END
      || COALESCE((SELECT r.label FROM public.app_roles r WHERE r.key = COALESCE(NEW.role_key, OLD.role_key)), COALESCE(NEW.role_key, OLD.role_key))
      || ' · ' || COALESCE(rsm_private.person_name(target), '');
  WHEN 'user_roles' THEN
    target := COALESCE(NEW.user_id, OLD.user_id);
    t := CASE WHEN TG_OP = 'DELETE' THEN 'Acesso removido: ' ELSE 'Acesso definido: ' END
      || CASE COALESCE(NEW.role, OLD.role)::text WHEN 'administrator' THEN 'Administrador' WHEN 'team' THEN 'Equipe' ELSE 'Cliente' END
      || ' · ' || COALESCE(rsm_private.person_name(target), '');
  WHEN 'member_access' THEN
    target := NEW.user_id;
    actor := COALESCE(actor, NEW.updated_by);
    IF TG_OP = 'UPDATE' AND NEW.active IS DISTINCT FROM OLD.active THEN
      t := CASE WHEN NEW.active THEN 'Pessoa reativada: ' ELSE 'Pessoa desativada: ' END || COALESCE(rsm_private.person_name(target), '');
    ELSIF TG_OP = 'INSERT' AND NOT NEW.active THEN
      t := 'Pessoa desativada: ' || COALESCE(rsm_private.person_name(target), '');
    ELSIF (TG_OP = 'INSERT' AND NEW.see_all_clients) OR (TG_OP = 'UPDATE' AND NEW.see_all_clients IS DISTINCT FROM OLD.see_all_clients) THEN
      t := CASE WHEN NEW.see_all_clients THEN 'Ver todos os clientes ligado: ' ELSE 'Ver todos os clientes desligado: ' END || COALESCE(rsm_private.person_name(target), '');
    ELSE
      RETURN NULL;
    END IF;
  WHEN 'member_area_overrides' THEN
    target := COALESCE(NEW.user_id, OLD.user_id);
    actor := COALESCE(actor, NEW.updated_by);
    t := 'Ajuste por pessoa: ' || COALESCE(rsm_private.person_name(target), '') || ' · ' || COALESCE(NEW.area, OLD.area) || ' → '
      || CASE WHEN TG_OP = 'DELETE' THEN 'padrão do papel' ELSE rsm_private.level_label(NEW.level) END;
  WHEN 'role_area_access' THEN
    IF TG_OP = 'UPDATE' AND NEW.level = OLD.level THEN RETURN NULL; END IF;
    t := 'Matriz alterada: ' || COALESCE((SELECT r.label FROM public.app_roles r WHERE r.key = COALESCE(NEW.role_key, OLD.role_key)), '') || ' · '
      || COALESCE(NEW.area, OLD.area) || ' → ' || CASE WHEN TG_OP = 'DELETE' THEN 'removido' ELSE rsm_private.level_label(NEW.level) END;
  WHEN 'client_team_members' THEN
    target := COALESCE(NEW.user_id, OLD.user_id);
    cid := COALESCE(NEW.client_id, OLD.client_id);
    IF TG_OP = 'UPDATE' THEN RETURN NULL; END IF;
    t := CASE WHEN TG_OP = 'DELETE' THEN 'Removido da equipe do cliente: ' ELSE 'Atribuído ao cliente: ' END
      || COALESCE(rsm_private.person_name(target), '') || ' · ' || COALESCE(rsm_private.client_name(cid), '');
  WHEN 'vault_credential_history' THEN
    IF NEW.action NOT IN ('viewed','viewed_backup_codes','revealed') AND NEW.action NOT LIKE 'view%' THEN RETURN NULL; END IF;
    k := 'vault';
    actor := COALESCE(NEW.changed_by, actor);
    SELECT v.client_id, 'Senha vista: ' || v.platform || COALESCE(' · ' || rsm_private.client_name(v.client_id), ' · Acessos da agência')
      INTO cid, t FROM public.vault_credentials v WHERE v.id = NEW.credential_id;
    t := COALESCE(t, 'Senha vista');
  WHEN 'clients' THEN
    k := 'deletion'; cid := NULL;
    t := 'Cliente excluído: ' || COALESCE(NULLIF(btrim(OLD.trade_name),''), OLD.name);
  WHEN 'posts' THEN
    k := 'deletion'; cid := OLD.client_id;
    t := 'Post excluído: ' || COALESCE(NULLIF(btrim(OLD.title),''), 'sem título') || COALESCE(' · ' || rsm_private.client_name(OLD.client_id), '');
  WHEN 'tasks' THEN
    k := 'deletion'; cid := OLD.client_id;
    t := 'Tarefa excluída: ' || COALESCE(NULLIF(btrim(OLD.title),''), 'sem título');
  WHEN 'vault_credentials' THEN
    k := 'deletion'; cid := OLD.client_id;
    t := 'Acesso excluído: ' || OLD.platform || COALESCE(' · ' || rsm_private.client_name(OLD.client_id), '');
  WHEN 'client_freezes' THEN
    IF TG_OP <> 'INSERT' THEN RETURN NULL; END IF;
    k := 'critical'; cid := NEW.client_id;
    t := 'Cliente congelado: ' || COALESCE(rsm_private.client_name(NEW.client_id), '');
  WHEN 'client_exits' THEN
    IF TG_OP <> 'INSERT' THEN RETURN NULL; END IF;
    k := 'critical'; cid := NEW.client_id;
    t := 'Encerramento iniciado: ' || COALESCE(rsm_private.client_name(NEW.client_id), '');
  ELSE
    RETURN NULL;
  END CASE;
  INSERT INTO public.activity_log (actor_id, kind, title, detail, client_id, target_user_id)
  VALUES (actor, k, t, d, cid, target);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION rsm_private.l16_log() FROM PUBLIC, anon, authenticated;

DO $trg$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('user_app_roles','INSERT OR UPDATE OR DELETE'),
    ('user_roles','INSERT OR DELETE'),
    ('member_access','INSERT OR UPDATE'),
    ('member_area_overrides','INSERT OR UPDATE OR DELETE'),
    ('role_area_access','INSERT OR UPDATE OR DELETE'),
    ('client_team_members','INSERT OR DELETE'),
    ('vault_credential_history','INSERT'),
    ('clients','DELETE'),
    ('posts','DELETE'),
    ('tasks','DELETE'),
    ('vault_credentials','DELETE'),
    ('client_freezes','INSERT'),
    ('client_exits','INSERT')
  ) AS t(tbl, ev) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS l16_activity_log ON public.%I', r.tbl);
    EXECUTE format('CREATE TRIGGER l16_activity_log AFTER %s ON public.%I FOR EACH ROW EXECUTE FUNCTION rsm_private.l16_log()', r.ev, r.tbl);
  END LOOP;
END
$trg$;

-- histórico: os acessos a senhas já registrados entram no registro
INSERT INTO public.activity_log (created_at, actor_id, kind, title, client_id)
SELECT h.created_at, h.changed_by, 'vault',
       'Senha vista: ' || COALESCE(v.platform, '') || COALESCE(' · ' || rsm_private.client_name(v.client_id), ' · Acessos da agência'),
       v.client_id
FROM public.vault_credential_history h LEFT JOIN public.vault_credentials v ON v.id = h.credential_id
WHERE h.action LIKE 'view%';

-- ---------------------------------------------------------------------
-- 10. Visão da equipe (admin): papel, clientes atribuídos, último acesso
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.team_overview()
RETURNS TABLE(user_id uuid, name text, email text, is_admin boolean, roles text[], active boolean, see_all_clients boolean,
              last_sign_in_at timestamptz, invited_at timestamptz, client_ids uuid[], overrides jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'administrator') THEN
    RAISE EXCEPTION 'Apenas administradores' USING errcode = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, COALESCE(NULLIF(btrim(p.name),''), u.email)::text, u.email::text,
         public.has_role(u.id,'administrator'),
         COALESCE((SELECT array_agg(a.role_key ORDER BY a.role_key) FROM public.user_app_roles a JOIN public.app_roles r ON r.key = a.role_key
                   WHERE a.user_id = u.id AND a.role_key <> 'administrator'), ARRAY[]::text[]),
         COALESCE(m.active, true), COALESCE(m.see_all_clients, false),
         u.last_sign_in_at, u.invited_at,
         COALESCE((SELECT array_agg(DISTINCT x.cid) FROM (
            SELECT t.client_id cid FROM public.client_team_members t WHERE t.user_id = u.id
            UNION SELECT c.id FROM public.clients c WHERE u.id IN (c.account_manager_id, c.social_manager_id, c.traffic_manager_id)) x), ARRAY[]::uuid[]),
         COALESCE((SELECT jsonb_object_agg(o.area, o.level) FROM public.member_area_overrides o WHERE o.user_id = u.id), '{}'::jsonb)
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.member_access m ON m.user_id = u.id
  WHERE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id AND ur.role IN ('administrator','team'))
  ORDER BY public.has_role(u.id,'administrator') DESC, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.team_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_overview() TO authenticated;

-- ---------------------------------------------------------------------
-- 11. Funções do servidor: checagem antes de executar
--     A função original vai para o esquema rsm_wrapped (fora da API) e
--     a pública passa a checar área + cliente atribuído.
-- ---------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS rsm_wrapped;
GRANT USAGE ON SCHEMA rsm_wrapped TO anon, authenticated, service_role;

DO $wrap$
DECLARE
  r record; f record; v_call text; v_body text; v_check text; i int;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- posts
    ('approve_internal_review',   'public.rsm_gate_post_id(''conteudo'', $1, 2)'),
    ('change_calendar_media',     'public.rsm_gate_post_id(''conteudo'', $1, 2)'),
    ('return_to_production',      'public.rsm_gate_post_id(''conteudo'', $1, 2)'),
    ('save_calendar_post',        'public.rsm_gate_post_id(''conteudo'', $1, 2)'),
    ('set_post_instagram_link',   'public.rsm_gate_post_id(''conteudo|resultados'', $1, 2)'),
    ('record_external_decision',  'public.rsm_gate_post_id(''aprovacoes|conteudo'', $1, 2)'),
    ('create_approval_link',      'public.rsm_gate_post_id(''aprovacoes|conteudo'', $1, 2)'),
    ('get_post_review_history',   'public.rsm_gate_post_id(''conteudo|aprovacoes'', $1, 1)'),
    ('get_shared_post_versions',  'public.rsm_gate_post_id(''conteudo|aprovacoes'', $1, 1)'),
    ('ig_confirm_link',           'public.rsm_gate_post_id(''conteudo|resultados'', $2, 2)'),
    -- clientes
    ('approval_metrics',          'public.rsm_gate(''aprovacoes|conteudo'', $1, 1)'),
    ('client_hours_summary',      'public.rsm_gate(''tarefas|clientes'', $1, 1)'),
    ('client_report_links',       'public.rsm_gate(''relatorios'', $1, 1)'),
    ('create_month_link',         'public.rsm_gate(''aprovacoes'', $1, 2)'),
    ('generate_client_report',    'public.rsm_gate(''relatorios'', $1, 2)'),
    ('get_monthly_report_metrics','public.rsm_gate(''relatorios|resultados'', $1, 1)'),
    ('ig_begin_connect',          'public.rsm_gate(''clientes|resultados'', $1, 2)'),
    ('ig_disconnect',             'public.rsm_gate(''clientes'', $1, 3)'),
    ('ig_request_sync',           'public.rsm_gate(''resultados|conteudo'', $1, 1)'),
    ('initialize_client_onboarding','public.rsm_gate(''clientes'', $1, 2)'),
    ('sync_client_onboarding',    'public.rsm_gate(''clientes'', $1, 2)'),
    ('save_account_intake',       'public.rsm_gate(''clientes'', $1, 2)'),
    ('log_approval_send',         'public.rsm_gate(''aprovacoes'', $1, 2)'),
    ('pilot_report',              'public.rsm_gate(''aprovacoes'', $1, 1)'),
    ('post_month_usage',          'public.rsm_gate(''conteudo|clientes'', $1, 1)'),
    ('post_previous_balance',     'public.rsm_gate(''conteudo|clientes'', $1, 1)'),
    ('start_time_timer',          'public.rsm_gate(''tarefas'', $1, 2)'),
    ('convert_commercial_proposal','public.rsm_gate(''comercial'', NULL::uuid, 2)'),
    -- ações críticas (só admin)
    ('close_client_exit_now',     'NOT public.rsm_is_limited_staff()'),
    ('generate_monthly_reports',  'NOT public.rsm_is_limited_staff()'),
    ('log_client_report_sent',    'NOT public.rsm_is_limited_staff()'),
    ('publish_monthly_report',    'NOT public.rsm_is_limited_staff()'),
    -- senhas (atribuído ao cliente + "Ver acessos")
    ('vault_reveal_password',     'public.rsm_gate_cred($1, 1)'),
    ('vault_reveal_backup_codes', 'public.rsm_gate_cred($1, 1)'),
    ('vault_create_credential',   'public.rsm_gate_vault($6, 2)'),
    ('vault_update_credential',   'public.rsm_gate_cred($1, 2) AND public.rsm_gate_vault($7, 2)')
  ) AS t(fname, guard)
  LOOP
    FOR f IN
      SELECT p.oid, p.proname, p.pronargs, p.proretset, p.prorettype,
             pg_get_function_arguments(p.oid) AS args,
             pg_get_function_identity_arguments(p.oid) AS ident,
             pg_get_function_result(p.oid) AS res,
             (SELECT array_agg(a.rolname) FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) x
                JOIN pg_roles a ON a.oid = x.grantee WHERE x.privilege_type = 'EXECUTE') AS grantees,
             EXISTS (SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) x WHERE x.grantee = 0 AND x.privilege_type = 'EXECUTE') AS to_public
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = r.fname AND p.prokind = 'f'
    LOOP
      -- já embrulhada (migração reaplicada)? pula
      IF EXISTS (SELECT 1 FROM pg_proc q JOIN pg_namespace qn ON qn.oid = q.pronamespace
                 WHERE qn.nspname = 'rsm_wrapped' AND q.proname = f.proname
                   AND pg_get_function_identity_arguments(q.oid) = f.ident) THEN
        CONTINUE;
      END IF;
      EXECUTE format('ALTER FUNCTION public.%I(%s) SET SCHEMA rsm_wrapped', f.proname, f.ident);

      v_call := 'rsm_wrapped.' || quote_ident(f.proname) || '(';
      FOR i IN 1..f.pronargs LOOP
        v_call := v_call || CASE WHEN i > 1 THEN ', ' ELSE '' END || '$' || i;
      END LOOP;
      v_call := v_call || ')';

      v_check := format('IF auth.uid() IS NOT NULL AND NOT (%s) THEN RAISE EXCEPTION %L USING errcode = %L; END IF;',
                        r.guard, 'Sem permissão para esta ação neste cliente.', '42501');
      IF f.proretset THEN
        v_body := v_check || ' RETURN QUERY SELECT * FROM ' || v_call || ';';
      ELSIF f.prorettype = 'void'::regtype THEN
        v_body := v_check || ' PERFORM ' || v_call || ';';
      ELSE
        v_body := v_check || ' RETURN ' || v_call || ';';
      END IF;

      EXECUTE format('CREATE FUNCTION public.%I(%s) RETURNS %s LANGUAGE plpgsql SECURITY INVOKER SET search_path = '''' AS $f$ BEGIN %s END; $f$',
                     f.proname, f.args, f.res, v_body);
      EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC', f.proname, f.ident);
      IF f.to_public OR 'anon' = ANY (f.grantees) THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO anon', f.proname, f.ident);
      END IF;
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated, service_role', f.proname, f.ident);
    END LOOP;
  END LOOP;
END
$wrap$;

NOTIFY pgrst, 'reload schema';
