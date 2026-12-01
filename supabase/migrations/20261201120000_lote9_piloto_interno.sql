-- Lote 9 · Piloto interno do portal de aprovação
-- Cliente interno (fora do faturamento), aprovadores de teste, modo piloto no link
-- (cada pessoa decide todos os posts sem mudar a etapa), pesquisa e relatório.
-- Não altera dados de clientes reais. Idempotente.

-- 1. Cliente interno.
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS is_internal boolean NOT NULL DEFAULT false;

-- Cliente interno não entra em cobranças nem contratos.
CREATE OR REPLACE FUNCTION rsm_private.block_internal_billing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.clients WHERE id = NEW.client_id AND is_internal) THEN
    RAISE EXCEPTION 'Cliente interno não entra no faturamento nem nas cobranças.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.block_internal_billing() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_block_internal_billing ON public.finance_charges;
CREATE TRIGGER zz_block_internal_billing BEFORE INSERT OR UPDATE OF client_id ON public.finance_charges
FOR EACH ROW EXECUTE FUNCTION rsm_private.block_internal_billing();
DROP TRIGGER IF EXISTS zz_block_internal_billing ON public.finance_contracts;
CREATE TRIGGER zz_block_internal_billing BEFORE INSERT OR UPDATE OF client_id ON public.finance_contracts
FOR EACH ROW EXECUTE FUNCTION rsm_private.block_internal_billing();
DROP TRIGGER IF EXISTS zz_block_internal_billing ON public.client_contracts;
CREATE TRIGGER zz_block_internal_billing BEFORE INSERT OR UPDATE OF client_id ON public.client_contracts
FOR EACH ROW EXECUTE FUNCTION rsm_private.block_internal_billing();

-- 2. Aprovadores de teste (até 6 por cliente).
CREATE TABLE IF NOT EXISTS public.client_approvers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  whatsapp text CHECK (whatsapp IS NULL OR length(whatsapp) <= 30),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS client_approvers_client ON public.client_approvers(client_id);
ALTER TABLE public.client_approvers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_approvers_staff ON public.client_approvers;
CREATE POLICY client_approvers_staff ON public.client_approvers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
  WITH CHECK (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

CREATE OR REPLACE FUNCTION rsm_private.client_approvers_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.client_approvers WHERE client_id = NEW.client_id) >= 6 THEN
    RAISE EXCEPTION 'Limite de 6 aprovadores por cliente.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.client_approvers_limit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS client_approvers_limit ON public.client_approvers;
CREATE TRIGGER client_approvers_limit BEFORE INSERT ON public.client_approvers
FOR EACH ROW EXECUTE FUNCTION rsm_private.client_approvers_limit();

-- 3. Piloto: aberturas do link, decisões por pessoa e pesquisa.
CREATE TABLE IF NOT EXISTS public.pilot_link_opens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.approval_links(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  visitor text NOT NULL CHECK (length(visitor) BETWEEN 8 AND 64),
  name text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, visitor)
);
CREATE TABLE IF NOT EXISTS public.pilot_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.approval_links(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  person text NOT NULL,
  person_key text NOT NULL,
  decision public.approval_decision NOT NULL,
  feedback text,
  channel text NOT NULL DEFAULT 'link',
  decided_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, post_id, person_key)
);
CREATE TABLE IF NOT EXISTS public.pilot_survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.approval_links(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  person text NOT NULL,
  person_key text NOT NULL,
  had_doubt boolean,
  doubt_text text CHECK (doubt_text IS NULL OR length(doubt_text) <= 1000),
  ease smallint CHECK (ease IS NULL OR ease BETWEEN 0 AND 10),
  would_use text CHECK (would_use IS NULL OR would_use IN ('sim','talvez','nao')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, person_key)
);
ALTER TABLE public.pilot_link_opens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pilot_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pilot_survey_responses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pilot_link_opens_staff ON public.pilot_link_opens;
CREATE POLICY pilot_link_opens_staff ON public.pilot_link_opens FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));
DROP POLICY IF EXISTS pilot_decisions_staff ON public.pilot_decisions;
CREATE POLICY pilot_decisions_staff ON public.pilot_decisions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));
DROP POLICY IF EXISTS pilot_survey_staff ON public.pilot_survey_responses;
CREATE POLICY pilot_survey_staff ON public.pilot_survey_responses FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

-- 4. Decisão pelo link: no cliente interno, registra por pessoa e não muda a etapa do post.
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

  -- Modo piloto (cliente interno): cada pessoa decide todos os posts; a etapa não muda.
  IF c.is_internal THEN
    INSERT INTO public.pilot_decisions(link_id, client_id, post_id, person, person_key, decision, feedback)
    VALUES (_link.id, c.id, p.id, _name, lower(btrim(_name)), _decision, CASE WHEN target = 'changes_requested' THEN fb END)
    ON CONFLICT (link_id, post_id, person_key) DO UPDATE
      SET decision = EXCLUDED.decision, feedback = EXCLUDED.feedback, person = EXCLUDED.person, decided_at = now();
    IF target = 'changes_requested' THEN
      INSERT INTO public.post_comments(post_id, author_id, content, is_internal, guest_name)
      VALUES (p.id, coalesce(c.user_id, _link.created_by), 'Ajuste pedido (piloto): ' || fb, false, _name);
    END IF;
    RETURN 'pilot_' || target::text;
  END IF;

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

-- 5. Dados extras da página pública: modo piloto, @ do Instagram e decisões desta pessoa.
CREATE OR REPLACE FUNCTION public.public_link_meta(_token text, _name text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; c public.clients; handle text; mine jsonb := '[]'::jsonb; key text := lower(btrim(coalesce(_name, '')));
BEGIN
  l := rsm_private.resolve_link(_token);
  IF rsm_private.link_state(l) <> 'ok' THEN RETURN jsonb_build_object('pilot', false); END IF;
  SELECT * INTO c FROM public.clients WHERE id = coalesce(l.client_id, (SELECT client_id FROM public.posts WHERE id = l.post_id));
  SELECT a.identifier INTO handle FROM public.client_accounts a
   WHERE a.client_id = c.id AND a.platform ILIKE '%instagram%' AND nullif(btrim(a.identifier), '') IS NOT NULL
   ORDER BY a.created_at LIMIT 1;
  IF c.is_internal AND key <> '' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('post_id', d.post_id, 'decision', d.decision)), '[]'::jsonb) INTO mine
      FROM public.pilot_decisions d WHERE d.link_id = l.id AND d.person_key = key;
  END IF;
  RETURN jsonb_build_object('pilot', c.is_internal, 'handle', handle, 'mine', mine,
    'survey_done', c.is_internal AND key <> '' AND EXISTS (SELECT 1 FROM public.pilot_survey_responses r WHERE r.link_id = l.id AND r.person_key = key));
END $$;
REVOKE ALL ON FUNCTION public.public_link_meta(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_link_meta(text, text) TO anon, authenticated;

-- Registro de quem abriu o link (só cliente interno).
CREATE OR REPLACE FUNCTION public.public_link_open(_token text, _visitor text, _name text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; cid uuid; nm text := nullif(left(btrim(coalesce(_name, '')), 80), '');
BEGIN
  l := rsm_private.resolve_link(_token);
  IF rsm_private.link_state(l) <> 'ok' OR _visitor IS NULL OR length(_visitor) NOT BETWEEN 8 AND 64 THEN RETURN; END IF;
  SELECT id INTO cid FROM public.clients WHERE id = coalesce(l.client_id, (SELECT client_id FROM public.posts WHERE id = l.post_id)) AND is_internal;
  IF cid IS NULL THEN RETURN; END IF;
  INSERT INTO public.pilot_link_opens(link_id, client_id, visitor, name)
  VALUES (l.id, cid, _visitor, nm)
  ON CONFLICT (link_id, visitor) DO UPDATE SET last_seen_at = now(), name = coalesce(EXCLUDED.name, public.pilot_link_opens.name);
END $$;
REVOKE ALL ON FUNCTION public.public_link_open(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_link_open(text, text, text) TO anon, authenticated;

-- Pesquisa rápida no fim do link (só cliente interno).
CREATE OR REPLACE FUNCTION public.public_pilot_survey(_token text, _name text, _had_doubt boolean, _doubt_text text,
  _ease integer, _would_use text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l public.approval_links; cid uuid; nm text := nullif(left(btrim(coalesce(_name, '')), 80), '');
BEGIN
  l := rsm_private.resolve_link(_token);
  IF rsm_private.link_state(l) <> 'ok' THEN RAISE EXCEPTION USING MESSAGE = 'link_' || rsm_private.link_state(l); END IF;
  SELECT id INTO cid FROM public.clients WHERE id = coalesce(l.client_id, (SELECT client_id FROM public.posts WHERE id = l.post_id)) AND is_internal;
  IF cid IS NULL THEN RAISE EXCEPTION 'Pesquisa indisponível.'; END IF;
  IF nm IS NULL THEN RAISE EXCEPTION 'Informe seu nome.'; END IF;
  IF _ease IS NOT NULL AND _ease NOT BETWEEN 0 AND 10 THEN RAISE EXCEPTION 'Nota de 0 a 10.'; END IF;
  IF _would_use IS NOT NULL AND _would_use NOT IN ('sim','talvez','nao') THEN RAISE EXCEPTION 'Resposta inválida.'; END IF;
  INSERT INTO public.pilot_survey_responses(link_id, client_id, person, person_key, had_doubt, doubt_text, ease, would_use)
  VALUES (l.id, cid, nm, lower(nm), _had_doubt, nullif(left(btrim(coalesce(_doubt_text, '')), 1000), ''), _ease, _would_use)
  ON CONFLICT (link_id, person_key) DO UPDATE SET had_doubt = EXCLUDED.had_doubt, doubt_text = EXCLUDED.doubt_text,
    ease = EXCLUDED.ease, would_use = EXCLUDED.would_use, person = EXCLUDED.person, created_at = now();
END $$;
REVOKE ALL ON FUNCTION public.public_pilot_survey(text, text, boolean, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_pilot_survey(text, text, boolean, text, integer, text) TO anon, authenticated;

-- 6. Relatório do piloto (equipe).
CREATE OR REPLACE FUNCTION public.pilot_report(_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team')) THEN
    RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501';
  END IF;
  WITH opens AS (
    SELECT visitor, lower(btrim(name)) AS key, min(opened_at) AS opened_at FROM public.pilot_link_opens
     WHERE client_id = _client_id GROUP BY visitor, lower(btrim(name))
  ), people AS (
    SELECT d.person_key AS key, max(d.person) AS person, count(*) AS decisions,
           count(*) FILTER (WHERE d.decision = 'approved') AS approved,
           count(*) FILTER (WHERE d.decision = 'changes_requested') AS changes,
           min(d.decided_at) AS first_decision, max(d.decided_at) AS last_decision
      FROM public.pilot_decisions d WHERE d.client_id = _client_id GROUP BY d.person_key
  ), timed AS (
    SELECT p.*, (SELECT min(o.opened_at) FROM opens o WHERE o.key = p.key) AS opened_at FROM people p
  )
  SELECT jsonb_build_object(
    'opened', (SELECT count(DISTINCT visitor) FROM opens),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('person', t.person, 'decisions', t.decisions, 'approved', t.approved,
                'changes', t.changes, 'opened_at', t.opened_at, 'first_decision', t.first_decision,
                'minutes', CASE WHEN t.opened_at IS NOT NULL THEN round(extract(epoch FROM (t.first_decision - t.opened_at)) / 60.0, 1) END)
                ORDER BY t.first_decision) FROM timed t), '[]'::jsonb),
    'avg_minutes', (SELECT round(avg(extract(epoch FROM (t.first_decision - t.opened_at)) / 60.0)::numeric, 1) FROM timed t WHERE t.opened_at IS NOT NULL),
    'posts', (SELECT count(DISTINCT post_id) FROM public.pilot_decisions WHERE client_id = _client_id),
    'changes', (SELECT count(*) FROM public.pilot_decisions WHERE client_id = _client_id AND decision = 'changes_requested'),
    'ease_avg', (SELECT round(avg(ease)::numeric, 1) FROM public.pilot_survey_responses WHERE client_id = _client_id),
    'surveys', (SELECT count(*) FROM public.pilot_survey_responses WHERE client_id = _client_id),
    'would_use', jsonb_build_object(
       'sim', (SELECT count(*) FROM public.pilot_survey_responses WHERE client_id = _client_id AND would_use = 'sim'),
       'talvez', (SELECT count(*) FROM public.pilot_survey_responses WHERE client_id = _client_id AND would_use = 'talvez'),
       'nao', (SELECT count(*) FROM public.pilot_survey_responses WHERE client_id = _client_id AND would_use = 'nao')),
    'doubts', (SELECT count(*) FROM public.pilot_survey_responses WHERE client_id = _client_id AND had_doubt),
    'responses', coalesce((SELECT jsonb_agg(jsonb_build_object('person', r.person, 'had_doubt', r.had_doubt, 'doubt_text', r.doubt_text,
                'ease', r.ease, 'would_use', r.would_use, 'at', r.created_at) ORDER BY r.created_at DESC)
                FROM public.pilot_survey_responses r WHERE r.client_id = _client_id), '[]'::jsonb),
    'feedback', coalesce((SELECT jsonb_agg(jsonb_build_object('person', d.person, 'post', p.title, 'feedback', d.feedback, 'at', d.decided_at) ORDER BY d.decided_at DESC)
                FROM public.pilot_decisions d JOIN public.posts p ON p.id = d.post_id
               WHERE d.client_id = _client_id AND d.decision = 'changes_requested'), '[]'::jsonb)
  ) INTO out;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.pilot_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pilot_report(uuid) TO authenticated;
