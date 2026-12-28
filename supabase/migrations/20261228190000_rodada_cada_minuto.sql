-- Publicação automática mais precisa (28/12/2026): a rodada passa de 5 em 5 minutos para todo minuto.
-- Como a rodada fica mais frequente, uma falha atrasada não pode mais apagar um post que outra rodada
-- já publicou: se o post já está publicado, o aviso de falha é ignorado.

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
    -- já publicado por outra rodada: nada a fazer
    IF EXISTS (SELECT 1 FROM public.post_autopublish WHERE post_id = _post_id AND status = 'published') THEN RETURN; END IF;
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

DO $$ BEGIN PERFORM cron.unschedule('rsm-ig-autopublish'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-ig-autopublish', '* * * * *', 'SELECT rsm_private.ig_publish_cron()');
