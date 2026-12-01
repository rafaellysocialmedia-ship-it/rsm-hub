-- Lote 8 · Portal do cliente v1
-- Link de aprovação sem login (post e "do mês"), canal da decisão, envio ao
-- cliente, lembretes e métricas. Compatível com as telas atuais. Idempotente.

-- 0. Extensão para o lembrete por e-mail (pg_cron chama o app).
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 1. Configurações por cliente.
ALTER TABLE public.client_portal_settings
  ADD COLUMN IF NOT EXISTS require_login_to_approve boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reminder_email_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS approval_message text;

-- 2. Links: além do link de um post, o link "do mês" de um cliente.
ALTER TABLE public.approval_links
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'post',
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS month date,
  ADD COLUMN IF NOT EXISTS expiring_notified_at timestamptz;
ALTER TABLE public.approval_links ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE public.approval_links ALTER COLUMN revision DROP NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.approval_links ADD CONSTRAINT approval_links_kind_check
    CHECK ((kind = 'post' AND post_id IS NOT NULL AND revision IS NOT NULL)
        OR (kind = 'month' AND client_id IS NOT NULL AND month IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS approval_links_month ON public.approval_links(client_id, month) WHERE kind = 'month';

-- 3. Canal da decisão no histórico.
ALTER TABLE public.post_review_events
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'portal',
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS note text;
DO $$ BEGIN
  ALTER TABLE public.post_review_events ADD CONSTRAINT post_review_events_channel_check
    CHECK (channel IN ('portal','link','equipe'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Comentário de quem decidiu pelo link (sem conta no app).
ALTER TABLE public.post_comments ADD COLUMN IF NOT EXISTS guest_name text;

-- 4. Envios ao cliente (e-mail ou WhatsApp) e lembretes.
CREATE TABLE IF NOT EXISTS public.approval_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month date NOT NULL,
  link_id uuid REFERENCES public.approval_links(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('email','whatsapp')),
  kind text NOT NULL DEFAULT 'send' CHECK (kind IN ('send','reminder')),
  post_ids uuid[] NOT NULL DEFAULT '{}',
  recipient text,
  message text,
  sent_by uuid REFERENCES public.profiles(id),
  sent_at timestamptz NOT NULL DEFAULT now(),
  team_reminded_at timestamptz,
  client_reminded_at timestamptz
);
ALTER TABLE public.approval_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS approval_sends_staff ON public.approval_sends;
CREATE POLICY approval_sends_staff ON public.approval_sends FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
  WITH CHECK (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));
GRANT SELECT, INSERT, UPDATE ON public.approval_sends TO authenticated;
CREATE INDEX IF NOT EXISTS approval_sends_client ON public.approval_sends(client_id, sent_at DESC);

-- 5. Configurações internas: endereço do app e chave da rotina de lembretes.
CREATE TABLE IF NOT EXISTS rsm_private.app_settings (key text PRIMARY KEY, value text NOT NULL);
ALTER TABLE rsm_private.app_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO rsm_private.app_settings(key, value) VALUES
  ('app_url', 'https://app.rsmmarketing.com.br'),
  ('reminder_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (key) DO NOTHING;

-- 6. O histórico registra canal e nome de quem decidiu.
CREATE OR REPLACE FUNCTION rsm_private.capture_review_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.posts;
  ch text := coalesce(nullif(current_setting('rsm.review_channel', true), ''), 'portal');
  who text := nullif(current_setting('rsm.review_actor', true), '');
BEGIN
  IF NEW.decision = 'pending' THEN RETURN NEW; END IF;
  SELECT * INTO p FROM public.posts WHERE id = NEW.post_id FOR UPDATE;
  NEW.reviewed_revision := p.content_revision; NEW.decided_at := clock_timestamp(); NEW.decided_by := auth.uid();
  INSERT INTO public.post_review_events(post_id, client_id, revision, decision, feedback, actor_id, actor_name, snapshot, channel, external_source, note)
  VALUES (p.id, p.client_id, p.content_revision, NEW.decision, NEW.feedback, auth.uid(),
          coalesce(who, (SELECT name FROM public.profiles WHERE id = auth.uid())),
          jsonb_build_object('title',p.title,'caption',p.caption,'script',p.script,'headline',p.headline,'slides',p.slides,'date',p.scheduled_date,
            'files',coalesce((SELECT jsonb_agg(jsonb_build_object('storage_path',f.storage_path,'file_name',f.file_name,'mime_type',f.mime_type)) FROM public.post_files f WHERE f.post_id=p.id),'[]'::jsonb)),
          ch, nullif(current_setting('rsm.review_source', true), ''), nullif(current_setting('rsm.review_note', true), ''));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.capture_review_event() FROM PUBLIC, anon, authenticated;

-- 7. Resolver um token (post ou mês).
CREATE OR REPLACE FUNCTION rsm_private.resolve_link(_token text) RETURNS public.approval_links
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.* FROM public.approval_links l
   WHERE l.token_hash = encode(sha256(convert_to(coalesce(_token,''), 'UTF8')), 'hex');
$$;
REVOKE ALL ON FUNCTION rsm_private.resolve_link(text) FROM PUBLIC, anon, authenticated;

-- Posts abertos para decisão no escopo do link.
CREATE OR REPLACE FUNCTION rsm_private.link_posts(_link public.approval_links) RETURNS SETOF public.posts
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.* FROM public.posts p
   WHERE (_link.kind = 'post' AND p.id = _link.post_id AND p.content_revision = _link.revision)
      OR (_link.kind = 'month' AND p.client_id = _link.client_id AND p.status = 'review'
          AND (p.scheduled_date IS NULL OR date_trunc('month', p.scheduled_date) = date_trunc('month', _link.month)));
$$;
REVOKE ALL ON FUNCTION rsm_private.link_posts(public.approval_links) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.link_state(_link public.approval_links) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.clients; s public.client_portal_settings;
BEGIN
  IF _link.id IS NULL THEN RETURN 'invalid'; END IF;
  IF _link.revoked_at IS NOT NULL THEN RETURN 'revoked'; END IF;
  IF _link.expires_at <= now() THEN RETURN 'expired'; END IF;
  SELECT * INTO c FROM public.clients WHERE id = coalesce(_link.client_id, (SELECT client_id FROM public.posts WHERE id = _link.post_id));
  IF c.id IS NULL OR c.status <> 'active' OR c.churned THEN RETURN 'invalid'; END IF;
  IF _link.kind = 'post' AND NOT EXISTS (SELECT 1 FROM public.posts p WHERE p.id = _link.post_id AND p.content_revision = _link.revision) THEN
    RETURN 'updated';
  END IF;
  SELECT * INTO s FROM public.client_portal_settings WHERE client_id = c.id;
  IF coalesce(s.require_login_to_approve, false)
     AND NOT (auth.uid() IS NOT NULL AND (auth.uid() = c.user_id OR public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))) THEN
    RETURN 'login_required';
  END IF;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION rsm_private.link_state(public.approval_links) FROM PUBLIC, anon, authenticated;

-- Mídia de posts com link ativo pode ser lida por quem tem o caminho (só o token revela o caminho).
CREATE OR REPLACE FUNCTION public.link_media_allowed(_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.posts p JOIN public.approval_links l
      ON (l.kind = 'post' AND l.post_id = p.id) OR (l.kind = 'month' AND l.client_id = p.client_id)
     WHERE p.id::text = split_part(_path, '/', 1)
       AND l.revoked_at IS NULL AND l.expires_at > now()
       AND (l.kind = 'post' OR (p.status IN ('review','approved','to_schedule','scheduled','changes_requested')
            AND (p.scheduled_date IS NULL OR date_trunc('month', p.scheduled_date) = date_trunc('month', l.month)))));
$$;
REVOKE ALL ON FUNCTION public.link_media_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_media_allowed(text) TO anon, authenticated;
DROP POLICY IF EXISTS approval_link_media_read ON storage.objects;
CREATE POLICY approval_link_media_read ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'post-files' AND public.link_media_allowed(name));

-- 8. Página pública do link (post ou mês).
CREATE OR REPLACE FUNCTION public.public_review(_token text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; st text; c public.clients; s public.client_portal_settings; posts jsonb; decided jsonb;
BEGIN
  l := rsm_private.resolve_link(_token);
  st := rsm_private.link_state(l);
  IF st IN ('invalid') THEN RETURN jsonb_build_object('state', st); END IF;
  SELECT * INTO c FROM public.clients WHERE id = coalesce(l.client_id, (SELECT client_id FROM public.posts WHERE id = l.post_id));
  SELECT * INTO s FROM public.client_portal_settings WHERE client_id = c.id;
  IF st <> 'ok' THEN
    RETURN jsonb_build_object('state', st, 'kind', l.kind, 'client', jsonb_build_object('name', coalesce(c.trade_name, c.name)), 'expires_at', l.expires_at);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'caption', p.caption, 'hashtags', p.hashtags, 'format', p.format,
      'scheduled_date', p.scheduled_date, 'scheduled_time', p.scheduled_time, 'updated_at', p.updated_at,
      'content_revision', p.content_revision, 'status', p.status, 'social_networks', p.social_networks, 'social_network', p.social_network,
      'files', coalesce((SELECT jsonb_agg(jsonb_build_object('storage_path', f.storage_path, 'mime_type', f.mime_type, 'file_name', f.file_name) ORDER BY f.sort_order, f.created_at, f.id)
                          FROM public.post_files f WHERE f.post_id = p.id), '[]'::jsonb))
    ORDER BY p.scheduled_date NULLS LAST, p.scheduled_time NULLS LAST, p.id), '[]'::jsonb)
    INTO posts
    FROM rsm_private.link_posts(l) p
   WHERE p.status = 'review';
  -- Decisões já tomadas por este link (para quem volta ao link).
  SELECT coalesce(jsonb_agg(jsonb_build_object('post_id', e.post_id, 'title', p.title, 'decision', e.decision, 'actor_name', e.actor_name, 'at', e.created_at) ORDER BY e.created_at), '[]'::jsonb)
    INTO decided
    FROM public.post_review_events e JOIN public.posts p ON p.id = e.post_id
   WHERE e.created_at >= l.created_at AND e.channel = 'link'
     AND ((l.kind = 'post' AND e.post_id = l.post_id)
       OR (l.kind = 'month' AND e.client_id = l.client_id AND (p.scheduled_date IS NULL OR date_trunc('month', p.scheduled_date) = date_trunc('month', l.month))));
  RETURN jsonb_build_object(
    'state', 'ok', 'kind', l.kind, 'month', l.month, 'expires_at', l.expires_at,
    'client', jsonb_build_object('id', c.id, 'name', coalesce(c.trade_name, c.name), 'logo', c.logo_url),
    'permissions', jsonb_build_object('approve', coalesce(s.can_approve, true), 'request_changes', coalesce(s.can_request_changes, true)),
    'posts', posts, 'decided', decided);
END $$;
REVOKE ALL ON FUNCTION public.public_review(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_review(text) TO anon, authenticated;

-- 9. Decisão pelo link.
CREATE OR REPLACE FUNCTION rsm_private.link_decide_one(_link public.approval_links, _post_id uuid, _expected timestamptz,
  _decision public.approval_decision, _feedback text, _name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.posts; s public.client_portal_settings; c public.clients; approval_id uuid; target public.post_status; fb text := nullif(btrim(_feedback), '');
BEGIN
  SELECT * INTO p FROM rsm_private.link_posts(_link) x WHERE x.id = _post_id;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Este conteúdo não faz parte deste link.'; END IF;
  SELECT * INTO p FROM public.posts WHERE id = _post_id FOR UPDATE;
  IF p.status <> 'review' THEN RAISE EXCEPTION 'Este conteúdo já foi decidido ou voltou para a equipe.'; END IF;
  IF _expected IS NOT NULL AND p.updated_at IS DISTINCT FROM _expected THEN
    RAISE EXCEPTION 'Este conteúdo foi atualizado. Recarregue a página para ver a versão nova.';
  END IF;
  SELECT * INTO s FROM public.client_portal_settings WHERE client_id = p.client_id;
  SELECT * INTO c FROM public.clients WHERE id = p.client_id;
  IF _decision = 'approved' THEN
    IF NOT coalesce(s.can_approve, true) THEN RAISE EXCEPTION 'Aprovação não permitida para esta conta.'; END IF;
    target := 'approved';
  ELSIF _decision = 'changes_requested' THEN
    IF NOT coalesce(s.can_request_changes, true) THEN RAISE EXCEPTION 'Pedidos de ajuste não permitidos para esta conta.'; END IF;
    IF fb IS NULL THEN RAISE EXCEPTION 'Conte o que gostaria de ajustar.'; END IF;
    target := 'changes_requested';
  ELSE RAISE EXCEPTION 'Decisão inválida'; END IF;
  PERFORM set_config('rsm.review_channel', 'link', true);
  PERFORM set_config('rsm.review_actor', _name, true);
  SELECT id INTO approval_id FROM public.post_approvals WHERE post_id = p.id ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
  IF approval_id IS NULL THEN
    INSERT INTO public.post_approvals(post_id, client_id, decision, feedback, decided_by)
    VALUES (p.id, p.client_id, _decision, fb, auth.uid());
  ELSE
    UPDATE public.post_approvals SET decision = _decision, feedback = fb, decided_by = auth.uid(), updated_at = now() WHERE id = approval_id;
  END IF;
  UPDATE public.posts SET status = target, updated_at = now() WHERE id = p.id;
  IF target = 'changes_requested' THEN
    INSERT INTO public.post_comments(post_id, author_id, content, is_internal, guest_name)
    VALUES (p.id, coalesce(c.user_id, auth.uid(), _link.created_by), 'Ajuste pedido: ' || fb, false, _name);
  END IF;
  PERFORM set_config('rsm.review_channel', '', true);
  PERFORM set_config('rsm.review_actor', '', true);
  RETURN target::text;
END $$;
REVOKE ALL ON FUNCTION rsm_private.link_decide_one(public.approval_links, uuid, timestamptz, public.approval_decision, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_decide(_token text, _post_id uuid, _decision public.approval_decision,
  _name text, _feedback text DEFAULT NULL, _expected_updated_at timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; st text; nm text := nullif(btrim(_name), ''); r text;
BEGIN
  l := rsm_private.resolve_link(_token);
  st := rsm_private.link_state(l);
  IF st <> 'ok' THEN RAISE EXCEPTION USING MESSAGE = 'link_' || st; END IF;
  IF nm IS NULL OR length(nm) < 2 OR length(nm) > 80 THEN RAISE EXCEPTION 'Informe seu nome para registrar a decisão.'; END IF;
  r := rsm_private.link_decide_one(l, _post_id, _expected_updated_at, _decision, _feedback, nm);
  RETURN jsonb_build_object('post_id', _post_id, 'status', r);
END $$;
REVOKE ALL ON FUNCTION public.public_decide(text, uuid, public.approval_decision, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_decide(text, uuid, public.approval_decision, text, text, timestamptz) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_approve_all(_token text, _name text, _items jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; st text; nm text := nullif(btrim(_name), ''); item jsonb; n integer := 0;
BEGIN
  l := rsm_private.resolve_link(_token);
  st := rsm_private.link_state(l);
  IF st <> 'ok' THEN RAISE EXCEPTION USING MESSAGE = 'link_' || st; END IF;
  IF nm IS NULL OR length(nm) < 2 OR length(nm) > 80 THEN RAISE EXCEPTION 'Informe seu nome para registrar a decisão.'; END IF;
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Nada para aprovar.'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(_items) LOOP
    PERFORM rsm_private.link_decide_one(l, (item->>'id')::uuid, (item->>'updated_at')::timestamptz, 'approved', NULL, nm);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.public_approve_all(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_approve_all(text, text, jsonb) TO anon, authenticated;

-- O link antigo de um post (tela com login) continua funcionando para o cliente logado.
-- (get_approval_link_post e decide_approval_link não mudam.)

-- 10. Equipe: link do mês, registro de envio e aprovação recebida por fora.
CREATE OR REPLACE FUNCTION public.create_month_link(_client_id uuid, _month date, _days integer DEFAULT 7) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; linkid uuid; exp timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team')) THEN
    RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501';
  END IF;
  IF _days NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Validade entre 1 e 30 dias'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = _client_id AND status = 'active' AND NOT churned) THEN
    RAISE EXCEPTION 'Cliente inativo';
  END IF;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  exp := now() + make_interval(days => _days);
  INSERT INTO public.approval_links(kind, client_id, month, token_hash, expires_at, created_by)
  VALUES ('month', _client_id, date_trunc('month', _month)::date, encode(sha256(convert_to(token, 'UTF8')), 'hex'), exp, auth.uid())
  RETURNING id INTO linkid;
  RETURN jsonb_build_object('token', token, 'id', linkid, 'expires_at', exp);
END $$;
REVOKE ALL ON FUNCTION public.create_month_link(uuid, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_month_link(uuid, date, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_approval_send(_client_id uuid, _month date, _link_id uuid, _channel text,
  _recipient text, _message text, _kind text DEFAULT 'send') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE sid uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team')) THEN
    RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.approval_sends(client_id, month, link_id, channel, kind, post_ids, recipient, message, sent_by)
  SELECT _client_id, date_trunc('month', _month)::date, _link_id, _channel, _kind,
         coalesce(array_agg(p.id), '{}'), _recipient, _message, auth.uid()
    FROM public.posts p
   WHERE p.client_id = _client_id AND p.status = 'review'
     AND (p.scheduled_date IS NULL OR date_trunc('month', p.scheduled_date) = date_trunc('month', _month))
  RETURNING id INTO sid;
  INSERT INTO public.client_timeline(client_id, actor_id, event_type, title, detail, visibility)
  VALUES (_client_id, auth.uid(), 'approval_sent',
          CASE WHEN _kind = 'reminder' THEN 'Lembrete de aprovação enviado' ELSE 'Conteúdos enviados para aprovação' END,
          CASE _channel WHEN 'email' THEN 'Por e-mail' ELSE 'Pelo WhatsApp' END, 'internal');
  RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.log_approval_send(uuid, date, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_approval_send(uuid, date, uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_external_decision(_post_id uuid, _decision public.approval_decision,
  _source text, _note text DEFAULT NULL, _feedback text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.posts; approval_id uuid; target public.post_status; actor text; fb text := nullif(btrim(coalesce(_feedback, _note)), '');
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team')) THEN
    RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501';
  END IF;
  IF _source NOT IN ('WhatsApp','E-mail','Reunião','Outro') THEN RAISE EXCEPTION 'Informe por onde a decisão chegou.'; END IF;
  SELECT * INTO p FROM public.posts WHERE id = _post_id FOR UPDATE;
  IF p.id IS NULL OR p.status <> 'review' THEN RAISE EXCEPTION 'Só dá para registrar a decisão de um post em Aprovação do cliente.'; END IF;
  IF _decision = 'approved' THEN target := 'approved';
  ELSIF _decision = 'changes_requested' THEN
    IF fb IS NULL THEN RAISE EXCEPTION 'Descreva o ajuste pedido pelo cliente.'; END IF;
    target := 'changes_requested';
  ELSE RAISE EXCEPTION 'Decisão inválida'; END IF;
  SELECT coalesce(nullif(btrim(name), ''), email) INTO actor FROM public.profiles WHERE id = auth.uid();
  PERFORM set_config('rsm.review_channel', 'equipe', true);
  PERFORM set_config('rsm.review_actor', coalesce(actor, 'Equipe') || ' (recebido por ' || _source || ')', true);
  PERFORM set_config('rsm.review_source', _source, true);
  PERFORM set_config('rsm.review_note', coalesce(nullif(btrim(_note), ''), ''), true);
  SELECT id INTO approval_id FROM public.post_approvals WHERE post_id = p.id ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
  IF approval_id IS NULL THEN
    INSERT INTO public.post_approvals(post_id, client_id, decision, feedback, decided_by) VALUES (p.id, p.client_id, _decision, CASE WHEN target = 'changes_requested' THEN fb END, auth.uid());
  ELSE
    UPDATE public.post_approvals SET decision = _decision, feedback = CASE WHEN target = 'changes_requested' THEN fb END, decided_by = auth.uid(), updated_at = now() WHERE id = approval_id;
  END IF;
  UPDATE public.posts SET status = target, updated_at = now() WHERE id = p.id;
  PERFORM set_config('rsm.review_channel', '', true);
  PERFORM set_config('rsm.review_actor', '', true);
  PERFORM set_config('rsm.review_source', '', true);
  PERFORM set_config('rsm.review_note', '', true);
  RETURN jsonb_build_object('post_id', p.id, 'status', target);
END $$;
REVOKE ALL ON FUNCTION public.record_external_decision(uuid, public.approval_decision, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_external_decision(uuid, public.approval_decision, text, text, text) TO authenticated;

-- 11. Métricas do piloto (mês atual e anterior).
CREATE OR REPLACE FUNCTION public.approval_metrics(_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb := '[]'::jsonb; m date; i int;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team')) THEN
    RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501';
  END IF;
  FOR i IN 0..1 LOOP
    m := (date_trunc('month', (now() AT TIME ZONE 'America/Fortaleza')) - make_interval(months => i))::date;
    out := out || jsonb_build_array((
      WITH ev AS (
        SELECT e.*,
               (SELECT max(s.sent_at) FROM public.approval_sends s
                 WHERE s.client_id = e.client_id AND e.post_id = ANY(s.post_ids) AND s.sent_at <= e.created_at) AS sent_at
          FROM public.post_review_events e
         WHERE e.client_id = _client_id AND e.decision <> 'pending'
           AND (e.created_at AT TIME ZONE 'America/Fortaleza') >= m
           AND (e.created_at AT TIME ZONE 'America/Fortaleza') < (m + interval '1 month')
      )
      SELECT jsonb_build_object(
        'month', m,
        'decisions', count(*),
        'avg_hours', round((avg(extract(epoch FROM (created_at - sent_at)) / 3600) FILTER (WHERE sent_at IS NOT NULL))::numeric, 1),
        'with_send', count(*) FILTER (WHERE sent_at IS NOT NULL),
        'portal_link', count(*) FILTER (WHERE channel IN ('portal','link')),
        'outside', count(*) FILTER (WHERE channel = 'equipe'),
        'changes', count(*) FILTER (WHERE decision = 'changes_requested'),
        'posts', count(DISTINCT post_id))
      FROM ev));
  END LOOP;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.approval_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approval_metrics(uuid) TO authenticated;

-- 12. Lembretes (rotina de hora em hora).
CREATE OR REPLACE FUNCTION rsm_private.approval_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s record; l record; lk public.approval_links; staff record; n integer := 0; pending int; due_email boolean := false;
  tomorrow date := ((now() AT TIME ZONE 'America/Fortaleza')::date + 1);
BEGIN
  -- Cliente sem resposta há 48 h: avisa a equipe (uma vez por envio).
  FOR s IN
    SELECT a.*, c.name AS client_name FROM public.approval_sends a JOIN public.clients c ON c.id = a.client_id
     WHERE a.kind = 'send' AND a.team_reminded_at IS NULL AND a.sent_at <= now() - interval '48 hours'
       AND c.status = 'active' AND NOT c.churned
  LOOP
    SELECT count(*) INTO pending FROM public.posts p
     WHERE p.id = ANY(s.post_ids) AND p.status = 'review'
       AND NOT EXISTS (SELECT 1 FROM public.post_review_events e WHERE e.post_id = p.id AND e.created_at > s.sent_at);
    IF pending > 0 AND NOT EXISTS (
         SELECT 1 FROM public.post_review_events e WHERE e.post_id = ANY(s.post_ids) AND e.created_at > s.sent_at) THEN
      FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator','team') LOOP
        INSERT INTO public.notifications(user_id, title, body, link)
        VALUES (staff.user_id, 'Cliente sem resposta há 48 h: ' || s.client_name,
                pending || ' post(s) aguardando aprovação. Reenvie pelo WhatsApp com a mensagem de lembrete.',
                '/clientes/' || s.client_id || '?tab=approvals');
      END LOOP;
      n := n + 1;
    END IF;
    UPDATE public.approval_sends SET team_reminded_at = now() WHERE id = s.id;
  END LOOP;

  -- Link vence amanhã: avisa a equipe (uma vez por link).
  FOR l IN
    SELECT a.id, c.id AS cid, c.name AS client_name FROM public.approval_links a
      JOIN public.clients c ON c.id = coalesce(a.client_id, (SELECT client_id FROM public.posts WHERE id = a.post_id))
     WHERE a.revoked_at IS NULL AND a.expiring_notified_at IS NULL
       AND (a.expires_at AT TIME ZONE 'America/Fortaleza')::date = tomorrow
  LOOP
    SELECT * INTO lk FROM public.approval_links WHERE id = l.id;
    IF EXISTS (SELECT 1 FROM rsm_private.link_posts(lk) p WHERE p.status = 'review') THEN
      FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator','team') LOOP
        INSERT INTO public.notifications(user_id, title, body, link)
        VALUES (staff.user_id, 'Link de aprovação vence amanhã: ' || l.client_name,
                'Ainda há posts aguardando decisão. Se precisar, envie um link novo.',
                '/clientes/' || l.cid || '?tab=approvals');
      END LOOP;
    END IF;
    UPDATE public.approval_links SET expiring_notified_at = now() WHERE id = l.id;
  END LOOP;

  -- E-mail de lembrete para o cliente: o app envia (chamado aqui quando há algum devido).
  due_email := EXISTS (SELECT 1 FROM public.approval_sends a JOIN public.clients c ON c.id = a.client_id
                        LEFT JOIN public.client_portal_settings st ON st.client_id = c.id
                       WHERE a.kind = 'send' AND a.client_reminded_at IS NULL
                         AND a.sent_at <= now() - interval '48 hours' AND a.sent_at > now() - interval '10 days'
                         AND nullif(btrim(c.email), '') IS NOT NULL AND coalesce(st.reminder_email_enabled, true));
  IF due_email THEN PERFORM rsm_private.call_reminder_endpoint(); END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION rsm_private.approval_reminders() FROM PUBLIC, anon, authenticated;

-- Chamada ao app para enviar os e-mails de lembrete (o app valida a chave).
CREATE OR REPLACE FUNCTION rsm_private.call_reminder_endpoint() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE url text; k text;
BEGIN
  SELECT value INTO url FROM rsm_private.app_settings WHERE key = 'app_url';
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'reminder_key';
  PERFORM net.http_post(
    url := url || '/api/approval/reminders',
    body := jsonb_build_object('key', k),
    headers := jsonb_build_object('Content-Type', 'application/json'));
END $$;
REVOKE ALL ON FUNCTION rsm_private.call_reminder_endpoint() FROM PUBLIC, anon, authenticated;

-- O app pede os lembretes devidos (com a chave) e recebe um link novo para cada um.
CREATE OR REPLACE FUNCTION public.due_client_reminders(_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s record; token text; linkid uuid; out jsonb := '[]'::jsonb; pending int; msg text;
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  FOR s IN
    SELECT a.*, c.name AS client_name, c.email AS client_email, c.responsible
      FROM public.approval_sends a
      JOIN public.clients c ON c.id = a.client_id
      LEFT JOIN public.client_portal_settings st ON st.client_id = c.id
     WHERE a.kind = 'send' AND a.client_reminded_at IS NULL AND a.sent_at <= now() - interval '48 hours'
       AND a.sent_at > now() - interval '10 days'
       AND c.status = 'active' AND NOT c.churned AND nullif(btrim(c.email), '') IS NOT NULL
       AND coalesce(st.reminder_email_enabled, true)
  LOOP
    SELECT count(*) INTO pending FROM public.posts p WHERE p.id = ANY(s.post_ids) AND p.status = 'review';
    IF pending > 0 AND NOT EXISTS (SELECT 1 FROM public.post_review_events e WHERE e.post_id = ANY(s.post_ids) AND e.created_at > s.sent_at) THEN
      token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      INSERT INTO public.approval_links(kind, client_id, month, token_hash, expires_at, created_by)
      VALUES ('month', s.client_id, s.month, encode(sha256(convert_to(token, 'UTF8')), 'hex'), now() + interval '7 days', s.sent_by)
      RETURNING id INTO linkid;
      out := out || jsonb_build_array(jsonb_build_object(
        'send_id', s.id, 'client_id', s.client_id, 'client_name', s.client_name, 'responsible', s.responsible,
        'email', s.client_email, 'month', s.month, 'pending', pending, 'token', token, 'link_id', linkid));
    END IF;
    UPDATE public.approval_sends SET client_reminded_at = now() WHERE id = s.id;
  END LOOP;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.due_client_reminders(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.due_client_reminders(text) TO anon, authenticated;

-- Registro do lembrete enviado por e-mail (o app confirma com a chave).
CREATE OR REPLACE FUNCTION public.log_client_reminder(_key text, _send_id uuid, _link_id uuid, _recipient text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s public.approval_sends;
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'reminder_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.approval_sends WHERE id = _send_id;
  IF s.id IS NULL THEN RETURN; END IF;
  INSERT INTO public.approval_sends(client_id, month, link_id, channel, kind, post_ids, recipient, message, sent_by, team_reminded_at, client_reminded_at)
  VALUES (s.client_id, s.month, _link_id, 'email', 'reminder', s.post_ids, _recipient, 'Lembrete automático', s.sent_by, now(), now());
END $$;
REVOKE ALL ON FUNCTION public.log_client_reminder(text, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_client_reminder(text, uuid, uuid, text) TO anon, authenticated;

-- Rotina de hora em hora.
DO $$
DECLARE j bigint;
BEGIN
  SELECT jobid INTO j FROM cron.job WHERE jobname = 'rsm-approval-reminders';
  IF j IS NULL THEN
    PERFORM cron.schedule('rsm-approval-reminders', '7 * * * *', 'select rsm_private.approval_reminders();');
  END IF;
END $$;
