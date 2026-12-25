-- Publicação automática na Página do Facebook (25/12/2026).
-- Só cria coisas novas (tabelas, funções) e ajusta a rodada do Instagram para respeitar as redes do post.
-- Nenhum dado existente é alterado.
--
-- Como funciona:
--  * Cada cliente pode ter uma Página do Facebook ligada (login do Facebook feito pela equipe).
--  * O token da Página fica cifrado em rsm_private e só o servidor lê.
--  * A mesma chave "Publicação automática" do cliente vale para Instagram e Facebook.
--  * Um post vai para o Facebook quando "Facebook" está nas redes do post e a Página está conectada.
--  * Um post vai para o Instagram quando "Instagram" está nas redes do post (ou o post não tem rede marcada,
--    como era até hoje).

-- 1. Página ligada a cada cliente.
CREATE TABLE IF NOT EXISTS public.facebook_page_connections (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  page_name text,
  picture_url text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disconnected','error')),
  last_error text,
  connected_by uuid,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.facebook_page_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facebook_page_connections FROM anon;
GRANT SELECT ON public.facebook_page_connections TO authenticated;
GRANT ALL ON public.facebook_page_connections TO service_role;
DROP POLICY IF EXISTS fb_page_select ON public.facebook_page_connections;
CREATE POLICY fb_page_select ON public.facebook_page_connections FOR SELECT TO authenticated
  USING ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
         AND public.rsm_gate('clientes', client_id, 1));

CREATE TABLE IF NOT EXISTS rsm_private.facebook_page_tokens (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  token_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Login em andamento: guarda o token do usuário (cifrado) só até a equipe escolher a Página (30 min).
CREATE TABLE IF NOT EXISTS rsm_private.facebook_oauth_states (
  state text PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  created_by uuid,
  user_token_enc text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Conectar.
CREATE OR REPLACE FUNCTION public.fb_begin_connect(_client_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE st text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  IF NOT ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
          AND public.rsm_gate('clientes', _client_id, 2)) THEN
    RAISE EXCEPTION 'Sem permissão para conectar a Página deste cliente' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = _client_id) THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  DELETE FROM rsm_private.facebook_oauth_states WHERE created_at < now() - interval '1 hour';
  INSERT INTO rsm_private.facebook_oauth_states(state, client_id, created_by) VALUES (st, _client_id, auth.uid());
  RETURN st;
END $$;
REVOKE ALL ON FUNCTION public.fb_begin_connect(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fb_begin_connect(uuid) TO authenticated;

-- Volta do login (servidor): guarda o token do usuário cifrado e devolve o cliente.
CREATE OR REPLACE FUNCTION public.fb_store_login(_state text, _user_token_enc text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  UPDATE rsm_private.facebook_oauth_states SET user_token_enc = _user_token_enc
   WHERE state = _state AND created_at > now() - interval '30 minutes' AND user_token_enc IS NULL
  RETURNING client_id INTO cid;
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.fb_store_login(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_store_login(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.fb_state_client(_state text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT client_id FROM rsm_private.facebook_oauth_states WHERE state = _state AND created_at > now() - interval '1 hour';
$$;
REVOKE ALL ON FUNCTION public.fb_state_client(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_state_client(text) TO service_role;

-- Escolha da Página (servidor, depois de conferir quem pediu): lê o token do usuário em andamento.
CREATE OR REPLACE FUNCTION public.fb_pending_login(_state text, _user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('client_id', client_id, 'user_token_enc', user_token_enc)
    FROM rsm_private.facebook_oauth_states
   WHERE state = _state AND created_by = _user AND user_token_enc IS NOT NULL
     AND created_at > now() - interval '30 minutes';
$$;
REVOKE ALL ON FUNCTION public.fb_pending_login(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_pending_login(text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fb_save_page(_state text, _user uuid, _page_id text, _page_name text, _picture text, _token_enc text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  DELETE FROM rsm_private.facebook_oauth_states
   WHERE state = _state AND created_by = _user AND created_at > now() - interval '30 minutes'
  RETURNING client_id INTO cid;
  IF cid IS NULL THEN RAISE EXCEPTION 'Conexão expirada. Tente conectar de novo.' USING ERRCODE = '42501'; END IF;
  IF coalesce(_page_id, '') = '' OR coalesce(_token_enc, '') = '' THEN RAISE EXCEPTION 'Dados da Página incompletos.'; END IF;
  INSERT INTO public.facebook_page_connections AS c (client_id, page_id, page_name, picture_url, status, last_error, connected_by, connected_at, updated_at)
  VALUES (cid, _page_id, _page_name, _picture, 'active', NULL, _user, now(), now())
  ON CONFLICT (client_id) DO UPDATE SET page_id = EXCLUDED.page_id, page_name = EXCLUDED.page_name,
    picture_url = EXCLUDED.picture_url, status = 'active', last_error = NULL, connected_by = EXCLUDED.connected_by,
    connected_at = now(), updated_at = now();
  INSERT INTO rsm_private.facebook_page_tokens(client_id, token_enc, updated_at) VALUES (cid, _token_enc, now())
  ON CONFLICT (client_id) DO UPDATE SET token_enc = EXCLUDED.token_enc, updated_at = now();
  INSERT INTO public.client_timeline(client_id, event_type, title, visibility)
  VALUES (cid, 'facebook_connected', 'Página do Facebook conectada: ' || coalesce(_page_name, _page_id), 'internal');
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.fb_save_page(text, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_save_page(text, uuid, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.fb_disconnect(_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
          AND public.rsm_gate('clientes', _client_id, 2)) THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;
  UPDATE public.facebook_page_connections SET status = 'disconnected', last_error = NULL, updated_at = now()
   WHERE client_id = _client_id;
  DELETE FROM rsm_private.facebook_page_tokens WHERE client_id = _client_id;
  INSERT INTO public.client_timeline(client_id, event_type, title, visibility)
  VALUES (_client_id, 'facebook_disconnected', 'Página do Facebook desconectada', 'internal');
END $$;
REVOKE ALL ON FUNCTION public.fb_disconnect(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fb_disconnect(uuid) TO authenticated;

-- 3. Fila do Facebook: um registro por post.
CREATE TABLE IF NOT EXISTS public.post_fb_autopublish (
  post_id uuid PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('processing','published','failed','retry')),
  attempts integer NOT NULL DEFAULT 0,
  error text,
  fb_post_id text,
  permalink text,
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.post_fb_autopublish ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_fb_autopublish FROM anon;
GRANT SELECT ON public.post_fb_autopublish TO authenticated;
GRANT ALL ON public.post_fb_autopublish TO service_role;
DROP POLICY IF EXISTS post_fb_autopub_select ON public.post_fb_autopublish;
CREATE POLICY post_fb_autopub_select ON public.post_fb_autopublish FOR SELECT TO authenticated
  USING ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
         AND public.rsm_gate('conteudo', client_id, 1));

CREATE OR REPLACE FUNCTION public.retry_post_fb_autopublish(_post_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  SELECT client_id INTO cid FROM public.post_fb_autopublish WHERE post_id = _post_id AND status = 'failed';
  IF cid IS NULL THEN RAISE EXCEPTION 'Este post não está com falha de publicação no Facebook.'; END IF;
  IF NOT ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
          AND public.rsm_gate('conteudo', cid, 2)) THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;
  UPDATE public.post_fb_autopublish SET status = 'retry', error = NULL, updated_at = now() WHERE post_id = _post_id;
END $$;
REVOKE ALL ON FUNCTION public.retry_post_fb_autopublish(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_post_fb_autopublish(uuid) TO authenticated;

-- Redes do post (lista + campo antigo), em minúsculas.
CREATE OR REPLACE FUNCTION rsm_private.post_has_network(p public.posts, _net text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM unnest(coalesce(p.social_networks, '{}'::text[]) || coalesce(p.social_network, '')) n
                  WHERE lower(trim(n)) = lower(_net));
$$;
CREATE OR REPLACE FUNCTION rsm_private.post_has_any_network(p public.posts)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM unnest(coalesce(p.social_networks, '{}'::text[]) || coalesce(p.social_network, '')) n
                  WHERE trim(n) <> '');
$$;

-- 4. Rodada do Facebook (só o servidor).
CREATE OR REPLACE FUNCTION public.fb_publish_claim(_limit integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb := '[]'::jsonb; r record; item jsonb;
BEGIN
  -- processamento travado há mais de 30 min vira falha
  UPDATE public.post_fb_autopublish SET status = 'failed', finished_at = now(), updated_at = now(),
         error = coalesce(error, 'A publicação foi interrompida. Use "Tentar de novo".')
   WHERE status = 'processing' AND started_at < now() - interval '30 minutes';

  FOR r IN
    SELECT p.*, j.status AS job_status, fc.page_id, fc.status AS conn_status, ft.token_enc,
           (EXISTS (SELECT 1 FROM public.post_approvals a WHERE a.post_id = p.id AND a.decision = 'approved'
                    AND (a.reviewed_revision IS NULL OR a.reviewed_revision >= p.content_revision))
            OR EXISTS (SELECT 1 FROM public.post_admin_releases rl WHERE rl.post_id = p.id
                    AND rl.content_revision >= p.content_revision)) AS approved
      FROM public.posts p
      JOIN public.client_autopublish ca ON ca.client_id = p.client_id AND ca.enabled
      JOIN public.facebook_page_connections fc ON fc.client_id = p.client_id AND fc.status = 'active'
      LEFT JOIN rsm_private.facebook_page_tokens ft ON ft.client_id = p.client_id
      LEFT JOIN public.post_fb_autopublish j ON j.post_id = p.id
     WHERE rsm_private.post_has_network(p, 'facebook')
       AND (p.status IN ('approved', 'to_schedule', 'scheduled')
            OR (p.status = 'published' AND p.publication_source = 'instagram_auto'))
       AND rsm_private.post_scheduled_at(p) <= now()
       AND (
         (j.post_id IS NULL AND rsm_private.post_scheduled_at(p) >= ca.enabled_at
                            AND rsm_private.post_scheduled_at(p) >= fc.connected_at
                            AND rsm_private.post_scheduled_at(p) > now() - interval '2 days')
         OR j.status = 'retry'
       )
     ORDER BY rsm_private.post_scheduled_at(p)
     LIMIT greatest(1, least(_limit, 10))
     FOR UPDATE OF p SKIP LOCKED
  LOOP
    INSERT INTO public.post_fb_autopublish AS q (post_id, client_id, status, attempts, started_at, updated_at)
    VALUES (r.id, r.client_id, 'processing', 1, now(), now())
    ON CONFLICT (post_id) DO UPDATE SET status = 'processing', attempts = q.attempts + 1, started_at = now(), updated_at = now();

    item := jsonb_build_object(
      'post_id', r.id, 'client_id', r.client_id, 'format', r.format,
      'caption', r.caption, 'hashtags', r.hashtags, 'approved', r.approved,
      'page_id', r.page_id, 'token_enc', r.token_enc,
      'files', (SELECT coalesce(jsonb_agg(jsonb_build_object('path', f.storage_path, 'mime', f.mime_type)
                       ORDER BY f.sort_order, f.created_at, f.id), '[]'::jsonb)
                  FROM public.post_files f WHERE f.post_id = r.id));
    out := out || jsonb_build_array(item);
  END LOOP;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.fb_publish_claim(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_publish_claim(integer) TO service_role;

-- Resultado do Facebook. Post só para Facebook vira Publicado aqui; com Instagram, quem marca é o Instagram.
CREATE OR REPLACE FUNCTION public.fb_publish_result(_post_id uuid, _ok boolean, _fb_post_id text, _permalink text, _error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.posts; cname text; u uuid;
BEGIN
  SELECT * INTO p FROM public.posts WHERE id = _post_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF _ok THEN
    UPDATE public.post_fb_autopublish SET status = 'published', fb_post_id = _fb_post_id, permalink = _permalink,
           error = NULL, finished_at = now(), updated_at = now() WHERE post_id = _post_id;
    IF NOT rsm_private.post_has_network(p, 'instagram') AND p.status <> 'published' THEN
      UPDATE public.posts SET status = 'published' WHERE id = _post_id;
      UPDATE public.posts SET publication_source = 'facebook_auto', publication_confirmed_at = now() WHERE id = _post_id;
    END IF;
  ELSE
    UPDATE public.post_fb_autopublish SET status = 'failed', error = left(coalesce(_error, 'Erro desconhecido'), 500),
           finished_at = now(), updated_at = now() WHERE post_id = _post_id;
    SELECT coalesce(trade_name, name) INTO cname FROM public.clients WHERE id = p.client_id;
    FOR u IN
      SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'administrator'
      UNION SELECT p.created_by WHERE p.created_by IS NOT NULL
    LOOP
      INSERT INTO public.notifications(user_id, client_id, title, body, link)
      VALUES (u, p.client_id, 'Falha ao publicar no Facebook: ' || coalesce(cname, 'cliente'),
              '"' || coalesce(p.headline, p.title) || '": ' || left(coalesce(_error, 'Erro desconhecido'), 300),
              '/posts?open=' || p.id);
    END LOOP;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.fb_publish_result(uuid, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_publish_result(uuid, boolean, text, text, text) TO service_role;

-- Página com token recusado pela Meta: marca a conexão com erro (servidor).
CREATE OR REPLACE FUNCTION public.fb_mark_page_error(_client_id uuid, _error text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.facebook_page_connections SET status = 'error', last_error = left(_error, 300), updated_at = now()
   WHERE client_id = _client_id AND status = 'active';
$$;
REVOKE ALL ON FUNCTION public.fb_mark_page_error(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fb_mark_page_error(uuid, text) TO service_role;

-- 5. Rodada do Instagram: igual à de 24/12, mais a regra das redes do post
--    (vai para o Instagram se "Instagram" estiver marcado, ou se o post não tiver nenhuma rede marcada).
CREATE OR REPLACE FUNCTION public.ig_publish_claim(_limit integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb := '[]'::jsonb; r record; item jsonb;
BEGIN
  UPDATE public.post_autopublish SET status = 'failed', finished_at = now(), updated_at = now(),
         error = coalesce(error, 'A publicação foi interrompida. Use "Tentar de novo".')
   WHERE status = 'processing' AND container_id IS NULL AND started_at < now() - interval '20 minutes';

  FOR r IN
    SELECT p.*, rsm_private.post_scheduled_at(p) AS due_at, j.status AS job_status, j.container_id AS job_container,
           c.id AS conn_id, c.ig_user_id, c.status AS conn_status, t.token_enc,
           (EXISTS (SELECT 1 FROM public.post_approvals a WHERE a.post_id = p.id AND a.decision = 'approved'
                    AND (a.reviewed_revision IS NULL OR a.reviewed_revision >= p.content_revision))
            OR EXISTS (SELECT 1 FROM public.post_admin_releases rl WHERE rl.post_id = p.id
                    AND rl.content_revision >= p.content_revision)) AS approved
      FROM public.posts p
      JOIN public.client_autopublish ca ON ca.client_id = p.client_id AND ca.enabled
      LEFT JOIN public.post_autopublish j ON j.post_id = p.id
      LEFT JOIN LATERAL (SELECT * FROM public.instagram_connections ic WHERE ic.client_id = p.client_id
                          ORDER BY (ic.status = 'active') DESC, ic.connected_at DESC LIMIT 1) c ON true
      LEFT JOIN rsm_private.instagram_tokens t ON t.connection_id = c.id
     WHERE p.status IN ('approved', 'to_schedule', 'scheduled')
       AND (rsm_private.post_has_network(p, 'instagram') OR NOT rsm_private.post_has_any_network(p))
       AND rsm_private.post_scheduled_at(p) <= now()
       AND (
         (j.post_id IS NULL AND rsm_private.post_scheduled_at(p) >= ca.enabled_at
                            AND rsm_private.post_scheduled_at(p) > now() - interval '2 days')
         OR j.status = 'retry'
         OR (j.status = 'processing' AND j.container_id IS NOT NULL AND j.updated_at < now() - interval '1 minute')
       )
     ORDER BY rsm_private.post_scheduled_at(p)
     LIMIT greatest(1, least(_limit, 10))
     FOR UPDATE OF p SKIP LOCKED
  LOOP
    INSERT INTO public.post_autopublish AS q (post_id, client_id, status, attempts, scheduled_at, started_at, updated_at)
    VALUES (r.id, r.client_id, 'processing', 1, r.due_at, now(), now())
    ON CONFLICT (post_id) DO UPDATE SET
      status = 'processing',
      attempts = q.attempts + CASE WHEN q.status = 'processing' THEN 0 ELSE 1 END,
      started_at = CASE WHEN q.status = 'processing' THEN q.started_at ELSE now() END,
      scheduled_at = r.due_at, updated_at = now();

    item := jsonb_build_object(
      'post_id', r.id, 'client_id', r.client_id, 'format', r.format,
      'caption', r.caption, 'hashtags', r.hashtags,
      'approved', r.approved, 'ig_user_id', r.ig_user_id,
      'connection_ok', (r.conn_status = 'active' AND r.token_enc IS NOT NULL),
      'token_enc', CASE WHEN r.conn_status = 'active' THEN r.token_enc END,
      'container_id', CASE WHEN r.job_status = 'processing' THEN r.job_container END,
      'files', (SELECT coalesce(jsonb_agg(jsonb_build_object('path', f.storage_path, 'mime', f.mime_type)
                       ORDER BY f.sort_order, f.created_at, f.id), '[]'::jsonb)
                  FROM public.post_files f WHERE f.post_id = r.id));
    out := out || jsonb_build_array(item);
  END LOOP;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.ig_publish_claim(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ig_publish_claim(integer) TO service_role;

-- 6. Conclusão automática de posts manuais: também não mexe em posts esperando o Facebook.
CREATE OR REPLACE FUNCTION rsm_private.complete_elapsed_manual_calendar_posts()
RETURNS integer LANGUAGE plpgsql SET search_path TO '' AS $function$
declare affected integer;
begin
  update public.posts as p
     set status = 'published'::public.post_status, updated_at = clock_timestamp()
   where p.status = 'scheduled'::public.post_status
     and p.publication_source = 'manual'
     and p.scheduled_date is not null and p.scheduled_time is not null
     and (p.scheduled_date + p.scheduled_time) <= (clock_timestamp() at time zone public.calendar_timezone())
     and not exists (
       select 1 from public.client_autopublish ca
        where ca.client_id = p.client_id and ca.enabled
          and ((p.scheduled_date + p.scheduled_time) at time zone public.calendar_timezone()) >= ca.enabled_at)
     and not exists (select 1 from public.post_autopublish j where j.post_id = p.id and j.status <> 'published')
     and not exists (select 1 from public.post_fb_autopublish j where j.post_id = p.id and j.status <> 'published');
  get diagnostics affected = row_count;
  return affected;
end;
$function$;
