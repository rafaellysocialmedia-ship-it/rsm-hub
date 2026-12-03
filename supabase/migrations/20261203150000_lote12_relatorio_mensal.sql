-- Lote 12 · Relatório mensal automático (rascunho → revisado → enviado), com link público de 90 dias.
-- Aditiva: não mexe nos relatórios antigos (client_monthly_reports) nem nos dados dos clientes.

-- 1. Relatórios.
CREATE TABLE IF NOT EXISTS public.client_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  report_month date NOT NULL CHECK (extract(day FROM report_month) = 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','reviewed','sent')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 4000),
  next_step text NOT NULL DEFAULT '' CHECK (length(next_step) <= 2000),
  hidden_sections text[] NOT NULL DEFAULT '{}',
  generated_at timestamptz NOT NULL DEFAULT now(),
  generated_by uuid,
  reviewed_at timestamptz,
  reviewed_by uuid,
  sent_at timestamptz,
  sent_by uuid,
  sent_channels text[] NOT NULL DEFAULT '{}',
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, report_month)
);
CREATE INDEX IF NOT EXISTS client_reports_month ON public.client_reports(report_month, status);
ALTER TABLE public.client_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_reports_staff_read ON public.client_reports;
CREATE POLICY client_reports_staff_read ON public.client_reports FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));

CREATE TABLE IF NOT EXISTS rsm_private.client_report_links (
  token text PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES public.client_reports(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS client_report_links_report ON rsm_private.client_report_links(report_id, expires_at DESC);
ALTER TABLE rsm_private.client_report_links ENABLE ROW LEVEL SECURITY;

-- Mensagem padrão do envio (editável por cliente).
ALTER TABLE public.client_portal_settings ADD COLUMN IF NOT EXISTS report_message text;

-- 2. Cálculos do mês (fuso de Fortaleza).
CREATE OR REPLACE FUNCTION rsm_private.report_bounds(_month date, OUT t0 timestamptz, OUT t1 timestamptz)
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (date_trunc('month', _month)::timestamp AT TIME ZONE 'America/Fortaleza'),
         ((date_trunc('month', _month) + interval '1 month')::timestamp AT TIME ZONE 'America/Fortaleza');
$$;

CREATE OR REPLACE FUNCTION rsm_private.ig_kind(_product text, _type text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN _type = 'CAROUSEL_ALBUM' THEN 'Carrossel' WHEN _product = 'REELS' THEN 'Reels'
              WHEN _product = 'STORY' THEN 'Story' ELSE 'Feed' END;
$$;

CREATE OR REPLACE FUNCTION rsm_private.ig_eng(_m jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce((_m->>'total_interactions')::int,
                  coalesce((_m->>'likes')::int,0) + coalesce((_m->>'comments')::int,0)
                  + coalesce((_m->>'saved')::int,0) + coalesce((_m->>'shares')::int,0));
$$;

-- Totais do Instagram num mês: mesma regra da tela Resultados (posts do mês, sem Stories).
CREATE OR REPLACE FUNCTION rsm_private.report_ig_month(_client_id uuid, _month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE b record; r jsonb; f_end int; f_start int; follows int;
BEGIN
  SELECT * INTO b FROM rsm_private.report_bounds(_month);
  SELECT jsonb_build_object(
           'posts', count(*),
           'reach', coalesce(sum((metrics->>'reach')::int), 0),
           'views', coalesce(sum((metrics->>'views')::int), 0),
           'engagement', coalesce(sum(rsm_private.ig_eng(metrics)), 0)),
         coalesce(sum((metrics->>'follows')::int), 0)
    INTO r, follows
    FROM public.instagram_media
   WHERE client_id = _client_id AND coalesce(media_product_type,'') <> 'STORY'
     AND posted_at >= b.t0 AND posted_at < b.t1;
  -- Seguidores ganhos: diferença do total diário (quando há histórico) ou soma dos seguidores vindos dos posts.
  SELECT d.followers INTO f_end FROM public.instagram_account_daily d
   WHERE d.client_id = _client_id AND d.followers IS NOT NULL AND d.day < (date_trunc('month', _month) + interval '1 month')::date
   ORDER BY d.day DESC LIMIT 1;
  SELECT d.followers INTO f_start FROM public.instagram_account_daily d
   WHERE d.client_id = _client_id AND d.followers IS NOT NULL AND d.day < date_trunc('month', _month)::date
   ORDER BY d.day DESC LIMIT 1;
  IF f_end IS NOT NULL AND f_start IS NOT NULL THEN
    r := r || jsonb_build_object('followers_gained', f_end - f_start, 'followers_method', 'daily');
  ELSE
    r := r || jsonb_build_object('followers_gained', follows, 'followers_method', 'posts');
  END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION rsm_private.report_ig_month(uuid, date) FROM PUBLIC, anon, authenticated;

-- Registro manual (clientes sem Instagram conectado): última coleta de cada post do mês.
CREATE OR REPLACE FUNCTION rsm_private.report_manual_month(_client_id uuid, _month date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH last AS (
    SELECT DISTINCT ON (pm.post_id) pm.*
      FROM public.post_metrics pm JOIN public.posts p ON p.id = pm.post_id
     WHERE p.client_id = _client_id AND pm.source = 'manual'
       AND date_trunc('month', p.scheduled_date) = date_trunc('month', _month)
     ORDER BY pm.post_id, pm.collected_at DESC, pm.updated_at DESC
  )
  SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object(
    'posts', count(*),
    'reach', coalesce(sum(reach), 0),
    'views', coalesce(sum(nullif(views, 0)), sum(video_views), 0),
    'engagement', coalesce(sum(likes + comments + shares + saves), 0),
    'followers_gained', coalesce(sum(followers_gained), 0),
    'followers_method', 'manual') END
  FROM last;
$$;
REVOKE ALL ON FUNCTION rsm_private.report_manual_month(uuid, date) FROM PUBLIC, anon, authenticated;

-- Retrato completo do relatório (guardado no rascunho; o envio mostra este retrato).
CREATE OR REPLACE FUNCTION rsm_private.report_snapshot(_client_id uuid, _month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  m date := date_trunc('month', _month)::date;
  pm date := (date_trunc('month', _month) - interval '1 month')::date;
  b record; c public.clients; conn public.instagram_connections;
  connected boolean; source text; cur jsonb; prev jsonb;
  fq jsonb; total_q int; vid_q int; post_q int; posts_done int; vids_done int; used int; led public.client_post_ledger;
  top jsonb; series jsonb; best jsonb; formats jsonb; traffic jsonb; spend numeric; leads int; ncamp int;
BEGIN
  SELECT * INTO c FROM public.clients WHERE id = _client_id;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  SELECT * INTO b FROM rsm_private.report_bounds(m);
  SELECT * INTO conn FROM public.instagram_connections WHERE client_id = _client_id AND status <> 'disconnected';
  connected := conn.id IS NOT NULL;

  IF connected THEN
    source := 'instagram';
    cur := rsm_private.report_ig_month(_client_id, m);
    prev := rsm_private.report_ig_month(_client_id, pm);
  ELSE
    cur := rsm_private.report_manual_month(_client_id, m);
    prev := rsm_private.report_manual_month(_client_id, pm);
    source := CASE WHEN cur IS NULL THEN 'none' ELSE 'manual' END;
  END IF;

  -- Entregas do plano: publicados no mês × contratados (vídeos = Reels e Vídeo).
  fq := coalesce(c.format_quotas, '{}'::jsonb);
  vid_q := coalesce((fq->>'Reels')::int, 0) + coalesce((fq->>'Vídeo')::int, 0);
  SELECT * INTO led FROM public.client_post_ledger WHERE client_id = _client_id AND year = extract(year FROM m) AND month = extract(month FROM m);
  total_q := coalesce(led.contracted, c.monthly_post_quota, 0);
  post_q := greatest(total_q - vid_q, 0);
  SELECT count(*) FILTER (WHERE status = 'published' AND coalesce(format,'') NOT IN ('Reels','Vídeo')),
         count(*) FILTER (WHERE status = 'published' AND format IN ('Reels','Vídeo')),
         count(*) FILTER (WHERE status::text NOT IN ('archived','rejected'))
    INTO posts_done, vids_done, used
    FROM public.posts WHERE client_id = _client_id AND date_trunc('month', scheduled_date) = m;

  -- Top 3 por engajamento, melhor formato e seguidores dia a dia (só Instagram conectado).
  IF connected THEN
    SELECT coalesce(jsonb_agg(x ORDER BY (x->>'engagement')::int DESC, (x->>'reach')::int DESC), '[]'::jsonb) INTO top FROM (
      SELECT jsonb_build_object('media_id', id, 'kind', rsm_private.ig_kind(media_product_type, media_type),
               'caption', left(regexp_replace(coalesce(caption,''), '\s+', ' ', 'g'), 140), 'permalink', permalink,
               'posted_at', posted_at, 'reach', coalesce((metrics->>'reach')::int, 0), 'views', coalesce((metrics->>'views')::int, 0),
               'engagement', rsm_private.ig_eng(metrics), 'post_id', post_id) x
        FROM public.instagram_media
       WHERE client_id = _client_id AND coalesce(media_product_type,'') <> 'STORY' AND posted_at >= b.t0 AND posted_at < b.t1
       ORDER BY rsm_private.ig_eng(metrics) DESC NULLS LAST, coalesce((metrics->>'reach')::int,0) DESC LIMIT 3) t;
    SELECT coalesce(jsonb_agg(jsonb_build_object('kind', k, 'posts', n, 'avg_reach', a) ORDER BY a DESC), '[]'::jsonb) INTO formats FROM (
      SELECT rsm_private.ig_kind(media_product_type, media_type) k, count(*) n, round(avg(coalesce((metrics->>'reach')::int,0))) a
        FROM public.instagram_media
       WHERE client_id = _client_id AND coalesce(media_product_type,'') <> 'STORY' AND posted_at >= b.t0 AND posted_at < b.t1
       GROUP BY 1) f;
    best := formats->0;
    SELECT coalesce(jsonb_agg(jsonb_build_object('day', day, 'followers', followers) ORDER BY day), '[]'::jsonb) INTO series
      FROM public.instagram_account_daily
     WHERE client_id = _client_id AND followers IS NOT NULL AND day >= m AND day < (m + interval '1 month')::date;
  END IF;

  -- Tráfego pago: só se houver campanha com números no mês.
  SELECT count(DISTINCT tc.id), coalesce(sum(tm.spend), 0), coalesce(sum(tm.leads), 0)
    INTO ncamp, spend, leads
    FROM public.traffic_campaigns tc JOIN public.traffic_metrics tm ON tm.campaign_id = tc.id
   WHERE tc.client_id = _client_id AND tm.collected_at >= m AND tm.collected_at < (m + interval '1 month')::date;
  IF ncamp > 0 AND (spend > 0 OR leads > 0) THEN
    traffic := jsonb_build_object('campaigns', ncamp, 'spend', spend, 'leads', leads,
                                  'cpl', CASE WHEN leads > 0 THEN round(spend / leads, 2) END);
  END IF;

  RETURN jsonb_build_object(
    'version', 1,
    'month', m, 'previous_month', pm,
    'client', jsonb_build_object('name', coalesce(nullif(c.trade_name,''), c.name), 'logo', c.logo_url),
    'instagram', jsonb_build_object('connected', connected, 'username', conn.username, 'connected_at', conn.connected_at,
                                    'last_sync_at', conn.last_sync_at),
    'source', source,
    'summary', cur, 'previous', prev,
    'deliveries', jsonb_build_object('posts_done', posts_done, 'posts_contracted', post_q, 'videos_done', vids_done,
                                     'videos_contracted', vid_q, 'total_contracted', total_q, 'used', used,
                                     'balance', coalesce(led.balance, total_q - used),
                                     'balance_source', CASE WHEN led.id IS NULL THEN 'estimate' ELSE 'ledger' END),
    'top', coalesce(top, '[]'::jsonb),
    'followers_series', coalesce(series, '[]'::jsonb),
    'formats', coalesce(formats, '[]'::jsonb),
    'best_format', best,
    'traffic', traffic,
    'generated_at', now());
END $$;
REVOKE ALL ON FUNCTION rsm_private.report_snapshot(uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION rsm_private.report_is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'administrator') OR public.has_role(auth.uid(),'team'));
$$;
REVOKE ALL ON FUNCTION rsm_private.report_is_staff() FROM PUBLIC, anon, authenticated;

-- 3. Gerar ou atualizar um rascunho (equipe). Relatório já enviado não muda.
CREATE OR REPLACE FUNCTION public.generate_client_report(_client_id uuid, _month date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.client_reports; m date := date_trunc('month', _month)::date;
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  IF m >= date_trunc('month', now() AT TIME ZONE 'America/Fortaleza')::date THEN
    RAISE EXCEPTION 'O relatório é do mês já encerrado. Escolha um mês anterior.';
  END IF;
  SELECT * INTO r FROM public.client_reports WHERE client_id = _client_id AND report_month = m FOR UPDATE;
  IF r.id IS NOT NULL AND r.status = 'sent' THEN RAISE EXCEPTION 'Este relatório já foi enviado e não muda mais.'; END IF;
  IF r.id IS NULL THEN
    INSERT INTO public.client_reports(client_id, report_month, data, generated_by)
    VALUES (_client_id, m, rsm_private.report_snapshot(_client_id, m), auth.uid()) RETURNING * INTO r;
  ELSE
    -- Números novos voltam para revisão.
    UPDATE public.client_reports SET data = rsm_private.report_snapshot(_client_id, m), generated_at = now(), generated_by = auth.uid(),
           status = 'draft', reviewed_at = NULL, reviewed_by = NULL, updated_at = now()
     WHERE id = r.id;
  END IF;
  RETURN r.id;
END $$;
REVOKE ALL ON FUNCTION public.generate_client_report(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_client_report(uuid, date) TO authenticated;

-- 4. Revisão.
CREATE OR REPLACE FUNCTION public.save_client_report(_id uuid, _comment text, _next_step text, _hidden text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.client_reports;
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.client_reports WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Relatório não encontrado'; END IF;
  IF r.status = 'sent' THEN RAISE EXCEPTION 'Este relatório já foi enviado e não muda mais.'; END IF;
  UPDATE public.client_reports SET comment = left(coalesce(_comment,''), 4000), next_step = left(coalesce(_next_step,''), 2000),
         hidden_sections = coalesce(_hidden, '{}'),
         status = CASE WHEN r.status = 'reviewed' AND btrim(coalesce(_comment,'')) = '' THEN 'draft' ELSE r.status END,
         updated_at = now()
   WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.save_client_report(uuid, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_client_report(uuid, text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_client_report_reviewed(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.client_reports;
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.client_reports WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Relatório não encontrado'; END IF;
  IF r.status = 'sent' THEN RETURN; END IF;
  IF btrim(r.comment) = '' THEN RAISE EXCEPTION 'Escreva o comentário da social media antes de marcar como revisado.'; END IF;
  UPDATE public.client_reports SET status = 'reviewed', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now() WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.mark_client_report_reviewed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_client_report_reviewed(uuid) TO authenticated;

-- 5. Link público (90 dias). O mesmo link é reaproveitado enquanto vale.
CREATE OR REPLACE FUNCTION public.client_report_link(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.client_reports; l rsm_private.client_report_links; tok text;
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.client_reports WHERE id = _id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Relatório não encontrado'; END IF;
  IF r.status = 'draft' THEN RAISE EXCEPTION 'Marque o relatório como revisado antes de gerar o link.'; END IF;
  SELECT * INTO l FROM rsm_private.client_report_links WHERE report_id = _id AND expires_at > now() + interval '7 days' ORDER BY expires_at DESC LIMIT 1;
  IF l.token IS NULL THEN
    tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    INSERT INTO rsm_private.client_report_links(token, report_id, created_by, expires_at)
    VALUES (tok, _id, auth.uid(), now() + interval '90 days') RETURNING * INTO l;
  END IF;
  RETURN jsonb_build_object('token', l.token, 'expires_at', l.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.client_report_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_report_link(uuid) TO authenticated;

-- Link já criado (para o histórico), sem criar um novo.
CREATE OR REPLACE FUNCTION public.client_report_links(_client_id uuid) RETURNS TABLE(report_id uuid, token text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT ON (l.report_id) l.report_id, l.token, l.expires_at
    FROM rsm_private.client_report_links l JOIN public.client_reports r ON r.id = l.report_id
   WHERE rsm_private.report_is_staff() AND r.client_id = _client_id
   ORDER BY l.report_id, l.expires_at DESC;
$$;
REVOKE ALL ON FUNCTION public.client_report_links(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_report_links(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_client_report_sent(_id uuid, _channel text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.client_reports;
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  IF _channel NOT IN ('email','whatsapp','link') THEN RAISE EXCEPTION 'Canal inválido'; END IF;
  SELECT * INTO r FROM public.client_reports WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Relatório não encontrado'; END IF;
  IF r.status = 'draft' THEN RAISE EXCEPTION 'Marque o relatório como revisado antes de enviar.'; END IF;
  UPDATE public.client_reports SET status = 'sent', sent_at = coalesce(sent_at, now()), sent_by = coalesce(sent_by, auth.uid()),
         sent_channels = (SELECT array_agg(DISTINCT x) FROM unnest(sent_channels || _channel) x), updated_at = now()
   WHERE id = _id;
  INSERT INTO public.client_timeline(client_id, event_type, title, detail, visibility, actor_id)
  VALUES (r.client_id, 'report_sent', 'Relatório de ' || to_char(r.report_month, 'MM/YYYY') || ' enviado',
          CASE _channel WHEN 'email' THEN 'Por e-mail' WHEN 'whatsapp' THEN 'Pelo WhatsApp' ELSE 'Link copiado' END, 'internal', auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.log_client_report_sent(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_client_report_sent(uuid, text) TO authenticated;

-- 6. Página pública (sem login): o token basta. Miniaturas vêm da última importação (os links do Instagram expiram).
CREATE OR REPLACE FUNCTION public.public_client_report(_token text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE l rsm_private.client_report_links; r public.client_reports; ws public.workspace_settings; thumbs jsonb;
BEGIN
  SELECT * INTO l FROM rsm_private.client_report_links WHERE token = coalesce(_token, '');
  IF l.token IS NULL THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  IF l.expires_at <= now() THEN RETURN jsonb_build_object('state', 'expired'); END IF;
  SELECT * INTO r FROM public.client_reports WHERE id = l.report_id;
  IF r.id IS NULL OR r.status = 'draft' THEN RETURN jsonb_build_object('state', 'invalid'); END IF;
  SELECT * INTO ws FROM public.workspace_settings WHERE id = 1;
  SELECT coalesce(jsonb_object_agg(m.id, m.thumbnail_url), '{}'::jsonb) INTO thumbs
    FROM public.instagram_media m
   WHERE m.id IN (SELECT t->>'media_id' FROM jsonb_array_elements(coalesce(r.data->'top', '[]'::jsonb)) t)
     AND m.thumbnail_url IS NOT NULL;
  RETURN jsonb_build_object('state', 'ok', 'expires_at', l.expires_at,
    'report', jsonb_build_object('id', r.id, 'month', r.report_month, 'data', r.data, 'comment', r.comment,
                                 'next_step', r.next_step, 'hidden', to_jsonb(r.hidden_sections)),
    'agency', jsonb_build_object('name', coalesce(nullif(ws.name,''), 'RSM Marketing'), 'logo_url', ws.logo_url),
    'thumbs', thumbs);
END $$;
REVOKE ALL ON FUNCTION public.public_client_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_client_report(text) TO anon, authenticated;

-- Abertura pelo cliente (a equipe logada não conta).
CREATE OR REPLACE FUNCTION public.public_client_report_opened(_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l rsm_private.client_report_links;
BEGIN
  IF rsm_private.report_is_staff() THEN RETURN; END IF;
  SELECT * INTO l FROM rsm_private.client_report_links WHERE token = coalesce(_token, '') AND expires_at > now();
  IF l.token IS NULL THEN RETURN; END IF;
  UPDATE public.client_reports SET first_opened_at = coalesce(first_opened_at, now()), last_opened_at = now(), open_count = open_count + 1
   WHERE id = l.report_id AND status = 'sent';
END $$;
REVOKE ALL ON FUNCTION public.public_client_report_opened(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_client_report_opened(text) TO anon, authenticated;

-- Logo do cliente visível na página do relatório enquanto o link vale.
CREATE OR REPLACE FUNCTION public.report_logo_allowed(_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clients c JOIN public.client_reports r ON r.client_id = c.id
      JOIN rsm_private.client_report_links l ON l.report_id = r.id
     WHERE c.logo_url = _path AND l.expires_at > now() AND r.status <> 'draft');
$$;
REVOKE ALL ON FUNCTION public.report_logo_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_logo_allowed(text) TO anon, authenticated;
DROP POLICY IF EXISTS report_link_logo_read ON storage.objects;
CREATE POLICY report_link_logo_read ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'client-logos' AND public.report_logo_allowed(name));

-- 7. Rotina: dia 1, 6h (Fortaleza) = 9h UTC. Rascunhos do mês anterior para clientes ativos (sem o cliente interno).
CREATE OR REPLACE FUNCTION rsm_private.generate_monthly_reports(_month date DEFAULT NULL, _include_internal boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := coalesce(date_trunc('month', _month)::date,
                           (date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') - interval '1 month')::date);
        c record; n int := 0; label text;
BEGIN
  FOR c IN SELECT id FROM public.clients
            WHERE status = 'active' AND NOT coalesce(churned, false) AND (_include_internal OR NOT coalesce(is_internal, false))
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.client_reports WHERE client_id = c.id AND report_month = m) THEN
      INSERT INTO public.client_reports(client_id, report_month, data) VALUES (c.id, m, rsm_private.report_snapshot(c.id, m));
      n := n + 1;
    END IF;
  END LOOP;
  IF n > 0 THEN
    label := (ARRAY['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month FROM m)::int];
    INSERT INTO public.notifications(user_id, title, body, link)
    SELECT DISTINCT ur.user_id, n || CASE WHEN n = 1 THEN ' relatório de ' ELSE ' relatórios de ' END || label || ' pronto' || CASE WHEN n = 1 THEN '' ELSE 's' END || ' para revisar',
           'Os rascunhos estão em Relatórios › Relatório mensal. Nada foi enviado ao cliente.', '/relatorios/mensal'
      FROM public.user_roles ur WHERE ur.role IN ('administrator','team');
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION rsm_private.generate_monthly_reports(date, boolean) FROM PUBLIC, anon, authenticated;

-- Equipe pode pedir a geração de um mês (ex.: incluir o cliente interno).
CREATE OR REPLACE FUNCTION public.generate_monthly_reports(_month date, _include_internal boolean DEFAULT false) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT rsm_private.report_is_staff() THEN RAISE EXCEPTION 'Área exclusiva da equipe' USING ERRCODE = '42501'; END IF;
  IF date_trunc('month', _month) >= date_trunc('month', now() AT TIME ZONE 'America/Fortaleza') THEN
    RAISE EXCEPTION 'O relatório é do mês já encerrado. Escolha um mês anterior.';
  END IF;
  RETURN rsm_private.generate_monthly_reports(_month, _include_internal);
END $$;
REVOKE ALL ON FUNCTION public.generate_monthly_reports(date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_reports(date, boolean) TO authenticated;

DO $$ BEGIN
  PERFORM cron.unschedule('rsm-monthly-reports');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('rsm-monthly-reports', '0 9 1 * *', 'SELECT rsm_private.generate_monthly_reports()');
