-- Lote 16b: notificações respeitam cliente atribuído e área Financeiro.
-- Cada notificação passa a guardar o cliente a que se refere e se é financeira.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS is_finance boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS notifications_client_idx ON public.notifications (client_id);

CREATE OR REPLACE FUNCTION rsm_private.notification_client(_title text, _body text, _link text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v uuid; m text;
BEGIN
  m := substring(coalesce(_link,'') from '/client(?:e)?s/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})');
  IF m IS NOT NULL THEN RETURN m::uuid; END IF;
  m := substring(coalesce(_link,'') from '[?&](?:open|post|postId|post_id)=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})');
  IF m IS NOT NULL THEN
    SELECT p.client_id INTO v FROM public.posts p WHERE p.id = m::uuid;
    IF v IS NOT NULL THEN RETURN v; END IF;
  END IF;
  -- título do post entre aspas no aviso
  m := substring(coalesce(_title,'') from '"(.+)"');
  IF m IS NOT NULL AND length(m) >= 6 THEN
    SELECT p.client_id INTO v FROM public.posts p WHERE p.title = m OR p.title LIKE (m || '%') ORDER BY p.updated_at DESC LIMIT 1;
    IF v IS NOT NULL THEN RETURN v; END IF;
  END IF;
  -- pelo nome do cliente (ou do login do cliente) no título/texto; vale o nome mais longo encontrado
  SELECT x.id INTO v FROM (
    SELECT c.id, n.nm FROM public.clients c
    CROSS JOIN LATERAL (VALUES (c.name), (c.trade_name),
      ((SELECT pr.name FROM public.profiles pr WHERE pr.id = c.user_id))) n(nm)
    WHERE n.nm IS NOT NULL AND length(btrim(n.nm)) >= 4
      AND (position(lower(btrim(n.nm)) in lower(coalesce(_title,''))) > 0
           OR position(lower(btrim(n.nm)) in lower(coalesce(_body,''))) > 0)
  ) x ORDER BY length(x.nm) DESC LIMIT 1;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION rsm_private.notification_is_finance(_title text, _body text, _link text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  -- avisos sobre posts (aprovações, comentários) nunca são financeiros, mesmo que o título do post fale de dinheiro
  SELECT coalesce(_link,'') ~* '/financeiro'
      OR (coalesce(_link,'') !~* '/(posts|conteudo)'
          AND (coalesce(_title,'') ~* '(mensalidade|cobran|pagamento|recibo|renova|fatura|boleto|inadimpl|lucro|margem)'
               OR coalesce(_body,'') ~* '(R\$|mensalidade|cobran|pagamento|recibo|fatura|boleto)'));
$$;
REVOKE ALL ON FUNCTION rsm_private.notification_client(text, text, text), rsm_private.notification_is_finance(text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.l16_notification_tag()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.client_id IS NULL THEN
    NEW.client_id := rsm_private.notification_client(NEW.title, NEW.body, NEW.link);
  END IF;
  NEW.is_finance := NEW.is_finance OR rsm_private.notification_is_finance(NEW.title, NEW.body, NEW.link);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION rsm_private.l16_notification_tag() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS l16_notification_tag ON public.notifications;
CREATE TRIGGER l16_notification_tag BEFORE INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION rsm_private.l16_notification_tag();

UPDATE public.notifications SET
  client_id = rsm_private.notification_client(title, body, link),
  is_finance = rsm_private.notification_is_finance(title, body, link)
WHERE true;

DROP POLICY IF EXISTS l16_select ON public.notifications;
CREATE POLICY l16_select ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT public.rsm_is_limited_staff()
    OR ((client_id IS NULL OR public.rsm_sees_client(client_id))
        AND (NOT is_finance OR public.rsm_area_level('financeiro') >= 1)));
