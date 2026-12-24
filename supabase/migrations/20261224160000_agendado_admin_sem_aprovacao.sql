-- Post agendado por administradora sai sem aprovação (pedido da Rafa, 24/12/2026).
--
-- Quando uma administradora coloca o post em Agendado, isso vale como liberação
-- para a publicação automática, sem aprovação interna nem do cliente. Vale para a
-- versão do conteúdo daquele momento: se o texto ou a mídia mudarem depois, a
-- liberação deixa de valer (igual à aprovação do cliente). Post agendado por
-- outra pessoa da equipe continua precisando da aprovação do cliente.

CREATE TABLE IF NOT EXISTS public.post_admin_releases (
  post_id uuid PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  content_revision integer NOT NULL,
  released_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  released_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.post_admin_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_admin_releases FROM anon, authenticated;
GRANT SELECT ON public.post_admin_releases TO authenticated;
GRANT ALL ON public.post_admin_releases TO service_role;
DROP POLICY IF EXISTS "Staff read admin releases" ON public.post_admin_releases;
CREATE POLICY "Staff read admin releases" ON public.post_admin_releases FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

CREATE OR REPLACE FUNCTION rsm_private.record_admin_release()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'scheduled'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'scheduled')
     AND auth.uid() IS NOT NULL
     AND public.has_role(auth.uid(), 'administrator') THEN
    INSERT INTO public.post_admin_releases (post_id, content_revision, released_by, released_at)
    VALUES (NEW.id, coalesce(NEW.content_revision, 0), auth.uid(), now())
    ON CONFLICT (post_id) DO UPDATE
      SET content_revision = EXCLUDED.content_revision, released_by = EXCLUDED.released_by, released_at = now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION rsm_private.record_admin_release() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_admin_release ON public.posts;
CREATE TRIGGER trg_record_admin_release
  AFTER INSERT OR UPDATE OF status ON public.posts
  FOR EACH ROW EXECUTE FUNCTION rsm_private.record_admin_release();

-- A rodada da publicação aceita a aprovação do cliente OU a liberação da administradora,
-- e considera todos os status que o calendário mostra como "Agendado" (aprovado, a agendar, agendado).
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
     WHERE p.status IN ('approved', 'to_schedule', 'scheduled')  -- a coluna "Agendado" do calendário junta os três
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
