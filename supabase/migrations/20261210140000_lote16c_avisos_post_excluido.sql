-- Lote 16c: avisos que citam post excluído mostram "Post excluído" e ficam sem link.
CREATE OR REPLACE FUNCTION rsm_private.l16_post_deleted_notifications()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.notifications n
     SET link = NULL, body = 'Post excluído'
   WHERE n.link LIKE '%' || OLD.id::text || '%'
      OR (coalesce(OLD.title,'') <> ''
          AND n.title LIKE '%"' || OLD.title || '%'
          AND (n.link IS NULL OR n.link !~ '[0-9a-f]{8}-[0-9a-f]{4}-')
          AND NOT EXISTS (SELECT 1 FROM public.posts p WHERE p.id <> OLD.id AND p.title = OLD.title));
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION rsm_private.l16_post_deleted_notifications() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS l16_post_deleted_notifications ON public.posts;
CREATE TRIGGER l16_post_deleted_notifications AFTER DELETE ON public.posts
FOR EACH ROW EXECUTE FUNCTION rsm_private.l16_post_deleted_notifications();

-- avisos antigos de posts que já não existem
UPDATE public.notifications n SET link = NULL, body = 'Post excluído'
 WHERE substring(n.link from '[?&](?:open|post|postId|post_id)=([0-9a-f-]{36})') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.posts p
                   WHERE p.id = substring(n.link from '[?&](?:open|post|postId|post_id)=([0-9a-f-]{36})')::uuid);

UPDATE public.notifications n SET link = NULL, body = 'Post excluído'
 WHERE n.title ~ '"[^"]{6,}"'
   AND coalesce(n.link,'') ~ '^/(posts|conteudo)'
   AND coalesce(n.link,'') !~ '[0-9a-f]{8}-[0-9a-f]{4}-'
   AND NOT EXISTS (SELECT 1 FROM public.posts p
                   WHERE p.title = substring(n.title from '"(.+)"')
                      OR p.title LIKE substring(n.title from '"(.+)"') || '%');
