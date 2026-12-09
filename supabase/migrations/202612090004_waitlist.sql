-- D-04: a tabela waitlist (usada por /api/waitlist em backend/core-app.ts) nao estava
-- versionada. Colunas usadas pelo backend: id, email, name, phone, source, referral_code,
-- referred_by, status. Acesso somente via service role (RLS ligada, sem policies e sem
-- grants para anon/authenticated). Idempotente; tolera tabela ja criada manualmente.
CREATE TABLE IF NOT EXISTS public.waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text,
  phone text,
  source text NOT NULL DEFAULT 'landing_page',
  referral_code text NOT NULL DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  referred_by uuid REFERENCES public.waitlist(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Caso a tabela ja exista no banco real com formato parcial.
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'landing_page';
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS referral_code text NOT NULL DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.waitlist(id) ON DELETE SET NULL;
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.waitlist ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_key ON public.waitlist (email);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_referral_code_key ON public.waitlist (referral_code);
CREATE INDEX IF NOT EXISTS waitlist_referred_by_idx ON public.waitlist (referred_by) WHERE referred_by IS NOT NULL;

ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.waitlist FROM anon, authenticated;
