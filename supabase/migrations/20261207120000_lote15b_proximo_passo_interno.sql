-- Lote 15b: "Próximo passo" sai da tabela clients (que o cliente lê no portal)
-- e vai para uma tabela só da equipe. Assim o cliente não consegue lê-lo de forma nenhuma.

CREATE TABLE IF NOT EXISTS public.client_next_steps (
  client_id uuid PRIMARY KEY REFERENCES public.clients(id) ON DELETE CASCADE,
  next_step text NOT NULL CHECK (char_length(next_step) BETWEEN 1 AND 140),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.client_next_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Equipe lê próximo passo" ON public.client_next_steps;
CREATE POLICY "Equipe lê próximo passo" ON public.client_next_steps
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

DROP POLICY IF EXISTS "Equipe edita próximo passo" ON public.client_next_steps;
CREATE POLICY "Equipe edita próximo passo" ON public.client_next_steps
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'))
  WITH CHECK (public.has_role(auth.uid(), 'administrator') OR public.has_role(auth.uid(), 'team'));

REVOKE ALL ON public.client_next_steps FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_next_steps TO authenticated;

-- Copia o que já existir (hoje está vazio) e remove as colunas de clients.
INSERT INTO public.client_next_steps (client_id, next_step, updated_at)
SELECT id, left(next_step, 140), coalesce(next_step_updated_at, now())
FROM public.clients
WHERE nullif(trim(next_step), '') IS NOT NULL
ON CONFLICT (client_id) DO NOTHING;

ALTER TABLE public.clients DROP COLUMN IF EXISTS next_step;
ALTER TABLE public.clients DROP COLUMN IF EXISTS next_step_updated_at;
