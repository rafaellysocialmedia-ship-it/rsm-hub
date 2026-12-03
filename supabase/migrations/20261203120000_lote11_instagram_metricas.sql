-- Lote 11 · Importação automática das métricas do Instagram
-- (Instagram API with Instagram Login, graph.instagram.com). Aditiva e idempotente.
-- O token longo fica só no servidor: criptografado pelo app (AES-GCM) e guardado em rsm_private,
-- sem acesso pelo navegador. O banco agenda a rotina e chama o app com uma chave interna.

-- 1. Vínculo do post do RSM com o Instagram.
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS instagram_media_id text;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS instagram_permalink text;
CREATE UNIQUE INDEX IF NOT EXISTS posts_instagram_media_id_key ON public.posts(instagram_media_id) WHERE instagram_media_id IS NOT NULL;

-- Métricas: origem (manual x instagram) e as métricas novas.
ALTER TABLE public.post_metrics ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
ALTER TABLE public.post_metrics ADD COLUMN IF NOT EXISTS views integer;
ALTER TABLE public.post_metrics ADD COLUMN IF NOT EXISTS total_interactions integer;
ALTER TABLE public.post_metrics ADD COLUMN IF NOT EXISTS follows integer;
DO $$ BEGIN
  ALTER TABLE public.post_metrics ADD CONSTRAINT post_metrics_source_check CHECK (source IN ('manual','instagram'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS post_metrics_instagram_one ON public.post_metrics(post_id) WHERE source = 'instagram';

-- 2. Conexões (uma por cliente) e tokens.
-- Já existia uma public.instagram_connections antiga (vazia, outro formato, fora das migrações):
-- ela é renomeada para instagram_connections_antiga, sem apagar nada.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='instagram_connections' AND column_name='encrypted_access_token') THEN
    IF (SELECT count(*) FROM public.instagram_connections) > 0 THEN
      RAISE EXCEPTION 'A tabela antiga instagram_connections tem dados; revise antes de aplicar.';
    END IF;
    ALTER TABLE public.instagram_connections RENAME TO instagram_connections_antiga;
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.instagram_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL UNIQUE REFERENCES public.clients(id) ON DELETE CASCADE,
  ig_user_id text NOT NULL,
  username text,
  name text,
  account_type text,
  profile_picture_url text,
  followers_count integer,
  media_count integer,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','error','disconnected')),
  last_error text,
  token_expires_at timestamptz,
  token_refreshed_at timestamptz,
  connected_by uuid,
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_sync_at timestamptz,
  backfill_done boolean NOT NULL DEFAULT false,
  alerted_at timestamptz
);
ALTER TABLE public.instagram_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS instagram_connections_staff ON public.instagram_connections;
CREATE POLICY instagram_connections_staff ON public.instagram_connections FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

CREATE TABLE IF NOT EXISTS rsm_private.instagram_tokens (
  connection_id uuid PRIMARY KEY REFERENCES public.instagram_connections(id) ON DELETE CASCADE,
  token_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE rsm_private.instagram_tokens ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS rsm_private.instagram_oauth_states (
  state text PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
ALTER TABLE rsm_private.instagram_oauth_states ENABLE ROW LEVEL SECURITY;

-- 3. Mídias do Instagram e métricas da conta por dia.
CREATE TABLE IF NOT EXISTS public.instagram_media (
  id text PRIMARY KEY,
  connection_id uuid NOT NULL REFERENCES public.instagram_connections(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  link_status text NOT NULL DEFAULT 'external' CHECK (link_status IN ('linked','suggested','external')),
  link_source text,
  suggested_post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  media_type text,
  media_product_type text,
  caption text,
  permalink text,
  thumbnail_url text,
  posted_at timestamptz,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  metrics_updated_at timestamptz,
  next_sync_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS instagram_media_client ON public.instagram_media(client_id, posted_at DESC);
CREATE INDEX IF NOT EXISTS instagram_media_due ON public.instagram_media(connection_id, next_sync_at);
ALTER TABLE public.instagram_media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS instagram_media_staff ON public.instagram_media;
CREATE POLICY instagram_media_staff ON public.instagram_media FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

CREATE TABLE IF NOT EXISTS public.instagram_account_daily (
  connection_id uuid NOT NULL REFERENCES public.instagram_connections(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  day date NOT NULL,
  followers integer,
  reach integer,
  views integer,
  profile_views integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connection_id, day)
);
ALTER TABLE public.instagram_account_daily ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS instagram_daily_staff ON public.instagram_account_daily;
CREATE POLICY instagram_daily_staff ON public.instagram_account_daily FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

-- Chave interna da rotina e endereço do app que faz a importação.
INSERT INTO rsm_private.app_settings(key, value) VALUES
  ('ig_sync_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('ig_app_url', 'https://app.rsmmarketing.com.br')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION rsm_private.ig_check_key(_key text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF _key IS NULL OR _key <> (SELECT value FROM rsm_private.app_settings WHERE key = 'ig_sync_key') THEN
    RAISE EXCEPTION 'Chave inválida' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_check_key(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.ig_is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));
$$;
REVOKE ALL ON FUNCTION rsm_private.ig_is_staff() FROM PUBLIC, anon, authenticated;

-- Só endereços do próprio app (oficial ou de teste) recebem a chamada da rotina.
CREATE OR REPLACE FUNCTION rsm_private.ig_safe_origin(_origin text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN _origin ~ '^https://(app\.rsmmarketing\.com\.br|[a-z0-9-]+-rsm-hub\.rafaellysocialmedia\.workers\.dev)$' THEN _origin END;
$$;

-- Pede ao app uma rodada de importação (opcionalmente só de uma conexão).
CREATE OR REPLACE FUNCTION rsm_private.ig_ping(_connection_id uuid DEFAULT NULL, _origin text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE url text; k text;
BEGIN
  url := coalesce(rsm_private.ig_safe_origin(_origin), (SELECT value FROM rsm_private.app_settings WHERE key = 'ig_app_url'));
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'ig_sync_key';
  PERFORM net.http_post(
    url := url || '/api/instagram/sync',
    body := jsonb_build_object('key', k, 'connection_id', _connection_id),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 60000);
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_ping(uuid, text) FROM PUBLIC, anon, authenticated;

-- 4. Conectar (equipe inicia; o app conclui com o "state" de uso único).
CREATE OR REPLACE FUNCTION public.ig_begin_connect(_client_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE st text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  IF NOT rsm_private.ig_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = _client_id) THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  DELETE FROM rsm_private.instagram_oauth_states WHERE created_at < now() - interval '1 day';
  INSERT INTO rsm_private.instagram_oauth_states(state, client_id, created_by) VALUES (st, _client_id, auth.uid());
  RETURN st;
END $$;
REVOKE ALL ON FUNCTION public.ig_begin_connect(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ig_begin_connect(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.ig_state_client(_state text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT client_id FROM rsm_private.instagram_oauth_states WHERE state = _state AND created_at > now() - interval '1 day';
$$;
REVOKE ALL ON FUNCTION public.ig_state_client(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ig_state_client(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.ig_complete_connect(_state text, _profile jsonb, _token_enc text, _expires_in integer, _origin text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s rsm_private.instagram_oauth_states; cid uuid;
BEGIN
  SELECT * INTO s FROM rsm_private.instagram_oauth_states WHERE state = _state FOR UPDATE;
  IF s.state IS NULL OR s.used_at IS NOT NULL OR s.created_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'Conexão expirada. Tente conectar de novo.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(_profile->>'user_id', '') = '' OR coalesce(_token_enc, '') = '' THEN RAISE EXCEPTION 'Dados da conta incompletos.'; END IF;
  UPDATE rsm_private.instagram_oauth_states SET used_at = now() WHERE state = _state;
  -- Outra conta já ligada a este cliente: troca (a importação antiga continua no histórico do cliente).
  INSERT INTO public.instagram_connections AS c (client_id, ig_user_id, username, name, account_type, profile_picture_url,
      followers_count, media_count, status, last_error, token_expires_at, token_refreshed_at, connected_by, connected_at, alerted_at)
  VALUES (s.client_id, _profile->>'user_id', _profile->>'username', _profile->>'name', _profile->>'account_type',
      _profile->>'profile_picture_url', (_profile->>'followers_count')::int, (_profile->>'media_count')::int, 'active', NULL,
      now() + make_interval(secs => coalesce(_expires_in, 5184000)), now(), s.created_by, now(), NULL)
  ON CONFLICT (client_id) DO UPDATE SET
      ig_user_id = EXCLUDED.ig_user_id, username = EXCLUDED.username, name = EXCLUDED.name, account_type = EXCLUDED.account_type,
      profile_picture_url = EXCLUDED.profile_picture_url, followers_count = EXCLUDED.followers_count, media_count = EXCLUDED.media_count,
      status = 'active', last_error = NULL, token_expires_at = EXCLUDED.token_expires_at, token_refreshed_at = now(),
      connected_by = EXCLUDED.connected_by, connected_at = now(), alerted_at = NULL,
      backfill_done = CASE WHEN c.ig_user_id = EXCLUDED.ig_user_id THEN c.backfill_done ELSE false END
  RETURNING id INTO cid;
  INSERT INTO rsm_private.instagram_tokens(connection_id, token_enc, updated_at) VALUES (cid, _token_enc, now())
  ON CONFLICT (connection_id) DO UPDATE SET token_enc = EXCLUDED.token_enc, updated_at = now();
  INSERT INTO public.client_timeline(client_id, event_type, title, visibility)
  VALUES (s.client_id, 'instagram_connected', 'Instagram conectado: @' || coalesce(_profile->>'username', ''), 'internal');
  PERFORM rsm_private.ig_ping(cid, _origin);
  RETURN s.client_id;
END $$;
REVOKE ALL ON FUNCTION public.ig_complete_connect(text, jsonb, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ig_complete_connect(text, jsonb, text, integer, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.ig_disconnect(_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  IF NOT rsm_private.ig_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  UPDATE public.instagram_connections SET status = 'disconnected', last_error = NULL WHERE client_id = _client_id RETURNING id INTO cid;
  DELETE FROM rsm_private.instagram_tokens WHERE connection_id = cid;
  INSERT INTO public.client_timeline(client_id, event_type, title, visibility)
  VALUES (_client_id, 'instagram_disconnected', 'Instagram desconectado', 'internal');
END $$;
REVOKE ALL ON FUNCTION public.ig_disconnect(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ig_disconnect(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.ig_request_sync(_client_id uuid, _origin text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  IF NOT rsm_private.ig_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  SELECT id INTO cid FROM public.instagram_connections WHERE client_id = _client_id AND status = 'active';
  IF cid IS NULL THEN RAISE EXCEPTION 'Instagram não conectado para este cliente.'; END IF;
  UPDATE public.instagram_media SET next_sync_at = now() WHERE connection_id = cid AND posted_at > now() - interval '90 days';
  PERFORM rsm_private.ig_ping(cid, _origin);
END $$;
REVOKE ALL ON FUNCTION public.ig_request_sync(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ig_request_sync(uuid, text) TO authenticated;

-- 5. Trabalho da rotina: o app pede o que está devido (com a chave).
CREATE OR REPLACE FUNCTION public.ig_sync_work(_key text, _connection_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb;
BEGIN
  PERFORM rsm_private.ig_check_key(_key);
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'connection_id', c.id, 'client_id', c.client_id, 'ig_user_id', c.ig_user_id, 'username', c.username,
      'token_enc', t.token_enc, 'token_expires_at', c.token_expires_at,
      'needs_refresh', c.token_expires_at < now() + interval '10 days' AND coalesce(c.token_refreshed_at, c.connected_at) < now() - interval '1 day',
      'backfill', NOT c.backfill_done,
      'known', (SELECT coalesce(jsonb_object_agg(m.id, m.next_sync_at <= now()), '{}'::jsonb)
                  FROM public.instagram_media m WHERE m.connection_id = c.id AND m.posted_at > now() - interval '120 days'),
      'daily_until', (SELECT max(d.day) FROM public.instagram_account_daily d WHERE d.connection_id = c.id AND d.reach IS NOT NULL)
    )), '[]'::jsonb) INTO out
    FROM public.instagram_connections c JOIN rsm_private.instagram_tokens t ON t.connection_id = c.id
   WHERE c.status = 'active' AND (_connection_id IS NULL OR c.id = _connection_id);
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.ig_sync_work(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ig_sync_work(text, uuid) TO anon, authenticated;

-- Texto simples para comparar legendas (sem HTML, acentos comuns e pontuação).
CREATE OR REPLACE FUNCTION rsm_private.ig_norm(_t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT left(btrim(regexp_replace(regexp_replace(
           translate(lower(regexp_replace(coalesce(_t, ''), '<[^>]*>', ' ', 'g')),
                     'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
           '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g')), 40);
$$;

CREATE OR REPLACE FUNCTION rsm_private.ig_shortcode(_url text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (regexp_match(coalesce(_url, ''), 'instagram\.com/(?:[A-Za-z0-9_.]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)'))[1];
$$;

-- Casamento: link/ID guardado > data e hora (±2 h) + começo da legenda. Dúvida vai para "Confirmar vínculo".
CREATE OR REPLACE FUNCTION rsm_private.ig_match(_media_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.instagram_media; pid uuid; cap text; n_time int; best uuid; best_cap boolean; n_cap int;
BEGIN
  SELECT * INTO m FROM public.instagram_media WHERE id = _media_id FOR UPDATE;
  IF m.id IS NULL OR m.link_source = 'manual' THEN RETURN; END IF;
  -- 1. ID ou link já guardado no post.
  SELECT id INTO pid FROM public.posts WHERE instagram_media_id = m.id LIMIT 1;
  IF pid IS NULL AND rsm_private.ig_shortcode(m.permalink) IS NOT NULL THEN
    SELECT id INTO pid FROM public.posts
     WHERE client_id = m.client_id AND instagram_media_id IS NULL
       AND rsm_private.ig_shortcode(instagram_permalink) = rsm_private.ig_shortcode(m.permalink) LIMIT 1;
  END IF;
  IF pid IS NOT NULL THEN
    UPDATE public.posts SET instagram_media_id = m.id WHERE id = pid AND instagram_media_id IS DISTINCT FROM m.id;
    UPDATE public.instagram_media SET post_id = pid, link_status = 'linked', link_source = coalesce(link_source, 'link'), suggested_post_id = NULL WHERE id = m.id;
    RETURN;
  END IF;
  IF m.link_status = 'linked' THEN RETURN; END IF;
  IF m.media_product_type = 'STORY' THEN RETURN; END IF;
  -- 2. Candidatos: mesmo cliente, sem vínculo, data/hora a até 2 h (sem hora: mesmo dia).
  cap := rsm_private.ig_norm(m.caption);
  WITH cand AS (
    SELECT p.id,
           CASE WHEN p.scheduled_time IS NULL THEN p.scheduled_date = (m.posted_at AT TIME ZONE 'America/Fortaleza')::date
                ELSE abs(extract(epoch FROM ((p.scheduled_date + p.scheduled_time) AT TIME ZONE 'America/Fortaleza') - m.posted_at)) <= 7200 END AS time_ok,
           length(cap) >= 12 AND length(rsm_private.ig_norm(p.caption)) >= 12
             AND (left(rsm_private.ig_norm(p.caption), 25) = left(cap, 25)) AS cap_ok
      FROM public.posts p
     WHERE p.client_id = m.client_id AND p.instagram_media_id IS NULL
       AND p.scheduled_date BETWEEN (m.posted_at AT TIME ZONE 'America/Fortaleza')::date - 1 AND (m.posted_at AT TIME ZONE 'America/Fortaleza')::date + 1
       AND NOT EXISTS (SELECT 1 FROM public.instagram_media o WHERE o.post_id = p.id AND o.id <> m.id)
  )
  SELECT count(*) FILTER (WHERE time_ok),
         count(*) FILTER (WHERE cap_ok),
         (array_agg(id ORDER BY (time_ok AND cap_ok) DESC, cap_ok DESC, time_ok DESC))[1],
         bool_or(time_ok AND cap_ok)
    INTO n_time, n_cap, best, best_cap
    FROM cand WHERE time_ok OR cap_ok;
  IF best IS NULL THEN
    UPDATE public.instagram_media SET link_status = 'external', suggested_post_id = NULL WHERE id = m.id;
  ELSIF best_cap AND n_time = 1 AND n_cap = 1 THEN
    UPDATE public.posts SET instagram_media_id = m.id, instagram_permalink = coalesce(instagram_permalink, m.permalink) WHERE id = best;
    UPDATE public.instagram_media SET post_id = best, link_status = 'linked', link_source = 'auto', suggested_post_id = NULL WHERE id = m.id;
  ELSE
    UPDATE public.instagram_media SET link_status = 'suggested', suggested_post_id = best WHERE id = m.id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_match(text) FROM PUBLIC, anon, authenticated;

-- Copia as métricas importadas para o post do RSM (uma linha "instagram" por post).
CREATE OR REPLACE FUNCTION rsm_private.ig_copy_metrics(_media_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.instagram_media; x jsonb;
BEGIN
  SELECT * INTO m FROM public.instagram_media WHERE id = _media_id;
  IF m.post_id IS NULL OR m.metrics_updated_at IS NULL THEN RETURN; END IF;
  x := m.metrics;
  INSERT INTO public.post_metrics(post_id, network, source, reach, impressions, likes, comments, shares, saves, followers_gained,
      video_views, profile_visits, clicks, views, total_interactions, follows, collected_at, notes)
  VALUES (m.post_id, 'instagram', 'instagram', coalesce((x->>'reach')::int, 0), 0, coalesce((x->>'likes')::int, 0),
      coalesce((x->>'comments')::int, 0), coalesce((x->>'shares')::int, 0), coalesce((x->>'saved')::int, 0),
      coalesce((x->>'follows')::int, 0), coalesce((x->>'views')::int, 0), coalesce((x->>'profile_visits')::int, 0), 0,
      (x->>'views')::int, (x->>'total_interactions')::int, (x->>'follows')::int, m.metrics_updated_at, 'Importado do Instagram')
  ON CONFLICT (post_id) WHERE source = 'instagram' DO UPDATE SET
      reach = EXCLUDED.reach, likes = EXCLUDED.likes, comments = EXCLUDED.comments, shares = EXCLUDED.shares,
      saves = EXCLUDED.saves, followers_gained = EXCLUDED.followers_gained, video_views = EXCLUDED.video_views,
      profile_visits = EXCLUDED.profile_visits, views = EXCLUDED.views, total_interactions = EXCLUDED.total_interactions,
      follows = EXCLUDED.follows, collected_at = EXCLUDED.collected_at, updated_at = now();
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_copy_metrics(text) FROM PUBLIC, anon, authenticated;

-- Próxima atualização conforme a idade do post: até 7 dias a cada 6 h; 8–30 dias 1x/dia; até 90 dias 1x/semana.
CREATE OR REPLACE FUNCTION rsm_private.ig_next_sync(_posted timestamptz, _product text) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN _product = 'STORY' THEN CASE WHEN _posted > now() - interval '24 hours' THEN now() + interval '6 hours' END
    WHEN _posted > now() - interval '7 days' THEN now() + interval '6 hours'
    WHEN _posted > now() - interval '30 days' THEN now() + interval '1 day'
    WHEN _posted > now() - interval '90 days' THEN now() + interval '7 days'
    ELSE NULL END;
$$;

-- O app devolve o que importou.
CREATE OR REPLACE FUNCTION public.ig_sync_save(_key text, _payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.instagram_connections; it jsonb; d jsonb; err jsonb; staff record; saved int := 0; cname text;
BEGIN
  PERFORM rsm_private.ig_check_key(_key);
  SELECT * INTO c FROM public.instagram_connections WHERE id = (_payload->>'connection_id')::uuid FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Conexão não encontrada'; END IF;
  err := _payload->'error';
  IF err IS NOT NULL AND jsonb_typeof(err) = 'object' THEN
    -- Token inválido/expirado (código 190) ou permissão retirada: conexão cai e a equipe é avisada.
    IF coalesce((err->>'fatal')::boolean, false) THEN
      UPDATE public.instagram_connections SET status = CASE WHEN err->>'code' = '190' THEN 'expired' ELSE 'error' END,
             last_error = left(err->>'message', 300) WHERE id = c.id;
      IF c.alerted_at IS NULL OR c.alerted_at < now() - interval '1 day' THEN
        SELECT name INTO cname FROM public.clients WHERE id = c.client_id;
        FOR staff IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('administrator','team') LOOP
          INSERT INTO public.notifications(user_id, title, body, link)
          VALUES (staff.user_id, 'Reconectar Instagram de ' || coalesce(cname, 'cliente'),
                  'A conexão com @' || coalesce(c.username, '') || ' caiu. Abra a ficha do cliente e clique em "Reconectar Instagram".',
                  '/clientes/' || c.client_id || '?tab=settings');
        END LOOP;
        UPDATE public.instagram_connections SET alerted_at = now() WHERE id = c.id;
      END IF;
      RETURN jsonb_build_object('saved', 0, 'status', 'down');
    END IF;
    UPDATE public.instagram_connections SET last_error = left(err->>'message', 300) WHERE id = c.id;
  END IF;
  -- Token renovado.
  IF _payload ? 'token' AND coalesce(_payload->'token'->>'enc', '') <> '' THEN
    UPDATE rsm_private.instagram_tokens SET token_enc = _payload->'token'->>'enc', updated_at = now() WHERE connection_id = c.id;
    UPDATE public.instagram_connections
       SET token_expires_at = now() + make_interval(secs => coalesce((_payload->'token'->>'expires_in')::int, 5184000)),
           token_refreshed_at = now() WHERE id = c.id;
  END IF;
  -- Perfil.
  IF _payload ? 'profile' THEN
    UPDATE public.instagram_connections SET
      username = coalesce(_payload->'profile'->>'username', username),
      name = coalesce(_payload->'profile'->>'name', name),
      account_type = coalesce(_payload->'profile'->>'account_type', account_type),
      profile_picture_url = coalesce(_payload->'profile'->>'profile_picture_url', profile_picture_url),
      followers_count = coalesce((_payload->'profile'->>'followers_count')::int, followers_count),
      media_count = coalesce((_payload->'profile'->>'media_count')::int, media_count)
    WHERE id = c.id;
    INSERT INTO public.instagram_account_daily(connection_id, client_id, day, followers)
    VALUES (c.id, c.client_id, (now() AT TIME ZONE 'America/Fortaleza')::date, (_payload->'profile'->>'followers_count')::int)
    ON CONFLICT (connection_id, day) DO UPDATE SET followers = EXCLUDED.followers, updated_at = now();
  END IF;
  -- Mídias (com ou sem métricas novas).
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(_payload->'media', '[]'::jsonb)) LOOP
    INSERT INTO public.instagram_media AS x (id, connection_id, client_id, media_type, media_product_type, caption, permalink,
        thumbnail_url, posted_at, metrics, metrics_updated_at, next_sync_at)
    VALUES (it->>'id', c.id, c.client_id, it->>'media_type', it->>'media_product_type', it->>'caption', it->>'permalink',
        it->>'thumbnail_url', (it->>'timestamp')::timestamptz, coalesce(it->'metrics', '{}'::jsonb),
        CASE WHEN it ? 'metrics' THEN now() END,
        CASE WHEN it ? 'metrics' THEN rsm_private.ig_next_sync((it->>'timestamp')::timestamptz, it->>'media_product_type') ELSE now() END)
    ON CONFLICT (id) DO UPDATE SET
        caption = EXCLUDED.caption, permalink = EXCLUDED.permalink, thumbnail_url = coalesce(EXCLUDED.thumbnail_url, x.thumbnail_url),
        media_product_type = EXCLUDED.media_product_type, media_type = EXCLUDED.media_type,
        metrics = CASE WHEN it ? 'metrics' THEN x.metrics || EXCLUDED.metrics ELSE x.metrics END,
        metrics_updated_at = CASE WHEN it ? 'metrics' THEN now() ELSE x.metrics_updated_at END,
        next_sync_at = CASE WHEN it ? 'metrics' THEN rsm_private.ig_next_sync(x.posted_at, x.media_product_type) ELSE x.next_sync_at END;
    PERFORM rsm_private.ig_match(it->>'id');
    PERFORM rsm_private.ig_copy_metrics(it->>'id');
    saved := saved + 1;
  END LOOP;
  -- Métricas da conta por dia.
  FOR d IN SELECT * FROM jsonb_array_elements(coalesce(_payload->'daily', '[]'::jsonb)) LOOP
    INSERT INTO public.instagram_account_daily AS y (connection_id, client_id, day, reach, views, profile_views)
    VALUES (c.id, c.client_id, (d->>'day')::date, (d->>'reach')::int, (d->>'views')::int, (d->>'profile_views')::int)
    ON CONFLICT (connection_id, day) DO UPDATE SET
      reach = coalesce(EXCLUDED.reach, y.reach), views = coalesce(EXCLUDED.views, y.views),
      profile_views = coalesce(EXCLUDED.profile_views, y.profile_views), updated_at = now();
  END LOOP;
  UPDATE public.instagram_connections SET last_sync_at = now(),
         backfill_done = backfill_done OR coalesce((_payload->>'backfill_done')::boolean, false),
         last_error = CASE WHEN err IS NULL OR jsonb_typeof(err) <> 'object' THEN NULL ELSE last_error END
   WHERE id = c.id;
  RETURN jsonb_build_object('saved', saved, 'status', 'ok');
END $$;
REVOKE ALL ON FUNCTION public.ig_sync_save(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ig_sync_save(text, jsonb) TO anon, authenticated;

-- 6. Vínculo: equipe confirma, troca ou descarta a sugestão.
CREATE OR REPLACE FUNCTION public.ig_confirm_link(_media_id text, _post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.instagram_media;
BEGIN
  IF NOT rsm_private.ig_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM public.instagram_media WHERE id = _media_id FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Post do Instagram não encontrado'; END IF;
  IF _post_id IS NULL THEN
    -- "Não é nenhum destes": fica como publicado fora do RSM.
    UPDATE public.instagram_media SET link_status = 'external', suggested_post_id = NULL, link_source = 'manual' WHERE id = m.id;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.posts WHERE id = _post_id AND client_id = m.client_id) THEN
    RAISE EXCEPTION 'O post precisa ser do mesmo cliente.';
  END IF;
  UPDATE public.posts SET instagram_media_id = NULL WHERE instagram_media_id = m.id AND id <> _post_id;
  UPDATE public.instagram_media SET post_id = NULL, link_status = 'external' WHERE post_id = _post_id AND id <> m.id;
  UPDATE public.posts SET instagram_media_id = m.id, instagram_permalink = coalesce(instagram_permalink, m.permalink) WHERE id = _post_id;
  UPDATE public.instagram_media SET post_id = _post_id, link_status = 'linked', link_source = 'manual', suggested_post_id = NULL WHERE id = m.id;
  PERFORM rsm_private.ig_copy_metrics(m.id);
END $$;
REVOKE ALL ON FUNCTION public.ig_confirm_link(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ig_confirm_link(text, uuid) TO authenticated;

-- Link informado ao marcar como publicado.
CREATE OR REPLACE FUNCTION public.set_post_instagram_link(_post_id uuid, _permalink text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE code text := rsm_private.ig_shortcode(_permalink); mid text;
BEGIN
  IF NOT rsm_private.ig_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  IF nullif(btrim(_permalink), '') IS NULL THEN RETURN; END IF;
  IF code IS NULL THEN RAISE EXCEPTION 'Link do Instagram inválido. Use o link do post, por exemplo https://www.instagram.com/p/....'; END IF;
  UPDATE public.posts SET instagram_permalink = 'https://www.instagram.com/p/' || code || '/' WHERE id = _post_id;
  -- Se o post do Instagram já foi importado, liga na hora.
  SELECT m.id INTO mid FROM public.instagram_media m JOIN public.posts p ON p.client_id = m.client_id
   WHERE p.id = _post_id AND rsm_private.ig_shortcode(m.permalink) = code LIMIT 1;
  IF mid IS NOT NULL THEN PERFORM public.ig_confirm_link(mid, _post_id); END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_post_instagram_link(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_post_instagram_link(uuid, text) TO authenticated;

-- 7. Rotina: de hora em hora o banco chama o app; cada post só é atualizado quando está devido.
CREATE OR REPLACE FUNCTION rsm_private.ig_cron() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.instagram_connections WHERE status = 'active') THEN
    PERFORM rsm_private.ig_ping(NULL, NULL);
  END IF;
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_cron() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  PERFORM cron.unschedule('rsm-instagram-sync');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-instagram-sync', '23 * * * *', 'SELECT rsm_private.ig_cron()');

-- A rodada não terminou (limite de chamadas por execução): pede outra rodada logo em seguida.
CREATE OR REPLACE FUNCTION public.ig_continue(_key text, _connection_id uuid, _origin text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM rsm_private.ig_check_key(_key);
  PERFORM rsm_private.ig_ping(_connection_id, _origin);
END $$;
REVOKE ALL ON FUNCTION public.ig_continue(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ig_continue(text, uuid, text) TO anon, authenticated;
