-- Lote 21 · Publicação automática no Instagram.
-- Cria: chave por cliente (desligada por padrão), fila de publicação, funções e a rotina a cada 5 min.
-- Ajusta uma rotina existente (só código, nenhum dado é alterado): a conclusão automática de posts
-- "manuais" deixa de marcar como Publicado os posts de clientes com publicação automática ligada,
-- porque nesses o status só vira Publicado com a confirmação do Instagram.

-- 1. Chave por cliente.
CREATE TABLE IF NOT EXISTS public.client_autopublish (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  enabled_at timestamptz,
  updated_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.client_autopublish ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_autopublish FROM anon;
GRANT SELECT ON public.client_autopublish TO authenticated;
GRANT ALL ON public.client_autopublish TO service_role;
DROP POLICY IF EXISTS autopub_select ON public.client_autopublish;
CREATE POLICY autopub_select ON public.client_autopublish FOR SELECT TO authenticated
  USING ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
         AND public.rsm_gate('conteudo', client_id, 1));

-- Ligar/desligar: só administrador.
CREATE OR REPLACE FUNCTION public.set_client_autopublish(_client_id uuid, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrator') THEN
    RAISE EXCEPTION 'Só administrador liga a publicação automática' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.client_autopublish(client_id, enabled, enabled_at, updated_by, updated_at)
  VALUES (_client_id, _enabled, CASE WHEN _enabled THEN now() END, auth.uid(), now())
  ON CONFLICT (client_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    enabled_at = CASE WHEN EXCLUDED.enabled AND NOT public.client_autopublish.enabled THEN now()
                      WHEN EXCLUDED.enabled THEN public.client_autopublish.enabled_at END,
    updated_by = auth.uid(), updated_at = now();
END $$;
REVOKE ALL ON FUNCTION public.set_client_autopublish(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_client_autopublish(uuid, boolean) TO authenticated;

-- 2. Fila: um registro por post que passou pela publicação automática.
CREATE TABLE IF NOT EXISTS public.post_autopublish (
  post_id uuid PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('processing','published','failed','retry')),
  container_id text,
  attempts integer NOT NULL DEFAULT 0,
  error text,
  ig_media_id text,
  permalink text,
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS post_autopublish_status_idx ON public.post_autopublish(status);
ALTER TABLE public.post_autopublish ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_autopublish FROM anon;
GRANT SELECT ON public.post_autopublish TO authenticated;
GRANT ALL ON public.post_autopublish TO service_role;
DROP POLICY IF EXISTS post_autopub_select ON public.post_autopublish;
CREATE POLICY post_autopub_select ON public.post_autopublish FOR SELECT TO authenticated
  USING ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
         AND public.rsm_gate('conteudo', client_id, 1));

-- "Tentar de novo" depois de uma falha (equipe com edição de conteúdo no cliente).
CREATE OR REPLACE FUNCTION public.retry_post_autopublish(_post_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE cid uuid;
BEGIN
  SELECT client_id INTO cid FROM public.post_autopublish WHERE post_id = _post_id AND status = 'failed';
  IF cid IS NULL THEN RAISE EXCEPTION 'Este post não está com falha de publicação.'; END IF;
  IF NOT ((public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'))
          AND public.rsm_gate('conteudo', cid, 2)) THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;
  UPDATE public.post_autopublish SET status = 'retry', error = NULL, container_id = NULL, updated_at = now()
   WHERE post_id = _post_id;
END $$;
REVOKE ALL ON FUNCTION public.retry_post_autopublish(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_post_autopublish(uuid) TO authenticated;

-- Horário agendado do post como instante (fuso do calendário).
CREATE OR REPLACE FUNCTION rsm_private.post_scheduled_at(p public.posts)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN p.scheduled_date IS NULL OR p.scheduled_time IS NULL THEN NULL
         ELSE (p.scheduled_date + p.scheduled_time) AT TIME ZONE public.calendar_timezone() END;
$$;

-- 3. Trabalho da rodada (só o servidor, com a chave de serviço).
--    Separa os posts vencidos, marca como "processing" e devolve o que o app precisa para publicar.
CREATE OR REPLACE FUNCTION public.ig_publish_claim(_limit integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE out jsonb := '[]'::jsonb; r record; item jsonb;
BEGIN
  -- processamento travado há mais de 20 min sem container vira falha
  UPDATE public.post_autopublish SET status = 'failed', finished_at = now(), updated_at = now(),
         error = coalesce(error, 'A publicação foi interrompida. Use "Tentar de novo".')
   WHERE status = 'processing' AND container_id IS NULL AND started_at < now() - interval '20 minutes';

  FOR r IN
    SELECT p.*, rsm_private.post_scheduled_at(p) AS due_at, j.status AS job_status, j.container_id AS job_container,
           c.id AS conn_id, c.ig_user_id, c.status AS conn_status, t.token_enc,
           EXISTS (SELECT 1 FROM public.post_approvals a WHERE a.post_id = p.id AND a.decision = 'approved'
                    AND (a.reviewed_revision IS NULL OR a.reviewed_revision >= p.content_revision)) AS approved
      FROM public.posts p
      JOIN public.client_autopublish ca ON ca.client_id = p.client_id AND ca.enabled
      LEFT JOIN public.post_autopublish j ON j.post_id = p.id
      LEFT JOIN LATERAL (SELECT * FROM public.instagram_connections ic WHERE ic.client_id = p.client_id
                          ORDER BY (ic.status = 'active') DESC, ic.connected_at DESC LIMIT 1) c ON true
      LEFT JOIN rsm_private.instagram_tokens t ON t.connection_id = c.id
     WHERE p.status = 'scheduled'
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

-- Guarda o container de vídeo enquanto o Instagram processa (Reels/carrossel com vídeo).
CREATE OR REPLACE FUNCTION public.ig_publish_wait(_post_id uuid, _container_id text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.post_autopublish SET container_id = _container_id, updated_at = now() WHERE post_id = _post_id;
$$;
REVOKE ALL ON FUNCTION public.ig_publish_wait(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ig_publish_wait(uuid, text) TO service_role;

-- Resultado: Publicado só com a confirmação do Instagram; falha avisa a equipe.
CREATE OR REPLACE FUNCTION public.ig_publish_result(_post_id uuid, _ok boolean, _media_id text, _permalink text, _error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.posts; cname text; u uuid;
BEGIN
  SELECT * INTO p FROM public.posts WHERE id = _post_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF _ok THEN
    UPDATE public.posts SET status = 'published', instagram_media_id = _media_id,
           instagram_permalink = coalesce(_permalink, instagram_permalink)
     WHERE id = _post_id AND status <> 'published';
    -- o gatilho marca a origem como "manual" ao mudar o status; aqui registramos a origem real
    UPDATE public.posts SET publication_source = 'instagram_auto', publication_confirmed_at = now() WHERE id = _post_id;
    UPDATE public.post_autopublish SET status = 'published', ig_media_id = _media_id, permalink = _permalink,
           error = NULL, finished_at = now(), updated_at = now() WHERE post_id = _post_id;
  ELSE
    UPDATE public.post_autopublish SET status = 'failed', error = left(coalesce(_error, 'Erro desconhecido'), 500),
           container_id = NULL, finished_at = now(), updated_at = now() WHERE post_id = _post_id;
    SELECT coalesce(trade_name, name) INTO cname FROM public.clients WHERE id = p.client_id;
    FOR u IN
      SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'administrator'
      UNION SELECT p.created_by WHERE p.created_by IS NOT NULL
    LOOP
      INSERT INTO public.notifications(user_id, client_id, title, body, link)
      VALUES (u, p.client_id, 'Falha ao publicar: ' || coalesce(cname, 'cliente'),
              '"' || coalesce(p.headline, p.title) || '": ' || left(coalesce(_error, 'Erro desconhecido'), 300),
              '/posts?open=' || p.id);
    END LOOP;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.ig_publish_result(uuid, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ig_publish_result(uuid, boolean, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.ig_publish_check_key(_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT _key IS NOT NULL AND _key = (SELECT value FROM rsm_private.app_settings WHERE key = 'ig_publish_key');
$$;
REVOKE ALL ON FUNCTION public.ig_publish_check_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ig_publish_check_key(text) TO service_role;

INSERT INTO rsm_private.app_settings(key, value)
VALUES ('ig_publish_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (key) DO NOTHING;

-- 4. Rotina a cada 5 minutos: só chama o app quando há algum cliente com a chave ligada.
CREATE OR REPLACE FUNCTION rsm_private.ig_publish_cron()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE url text; k text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.client_autopublish WHERE enabled) THEN RETURN; END IF;
  SELECT value INTO url FROM rsm_private.app_settings WHERE key = 'ig_app_url';
  SELECT value INTO k FROM rsm_private.app_settings WHERE key = 'ig_publish_key';
  PERFORM net.http_post(url := coalesce(url, 'https://app.rsmmarketing.com.br') || '/api/instagram/publish-due',
    body := jsonb_build_object('key', k), headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 60000);
END $$;
REVOKE ALL ON FUNCTION rsm_private.ig_publish_cron() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN PERFORM cron.unschedule('rsm-ig-autopublish'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-ig-autopublish', '*/5 * * * *', 'SELECT rsm_private.ig_publish_cron()');

-- 5. Conclusão automática de posts manuais: não mexe nos posts que a publicação automática vai cuidar.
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
     and not exists (select 1 from public.post_autopublish j where j.post_id = p.id and j.status <> 'published');
  get diagnostics affected = row_count;
  return affected;
end;
$function$;
