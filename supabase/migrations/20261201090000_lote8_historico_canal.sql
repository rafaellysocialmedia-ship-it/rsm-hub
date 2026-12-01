-- Lote 8: o histórico de decisões mostra o canal (portal | link | equipe), a origem e a observação.
CREATE OR REPLACE FUNCTION rsm_private.review_history(_post_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE staff boolean := public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team');
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Autenticação obrigatória' USING ERRCODE='42501'; END IF;
 IF NOT staff AND NOT rsm_private.portal_post_allowed(_post_id,'can_view_history') THEN RETURN '[]'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',id,'revision',revision,'decision',decision,'feedback',feedback,'actor_name',actor_name,'created_at',created_at,
   'channel',channel,'external_source',CASE WHEN staff THEN external_source END,'note',CASE WHEN staff THEN note END,
   'snapshot',CASE WHEN rsm_private.portal_post_allowed(_post_id,'can_view_captions') OR staff THEN snapshot ELSE snapshot-'caption'-'script'-'headline'-'slides' END)
   ORDER BY created_at DESC) FROM public.post_review_events WHERE post_id=_post_id),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION rsm_private.review_history(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION rsm_private.review_history(uuid) TO authenticated;
