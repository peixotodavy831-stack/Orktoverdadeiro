-- Pagamentos confirmados cujo dono nao pode ser identificado (orcamento ja purgado pela retencao
-- e sem registro anterior). Evita perder dinheiro recebido: o webhook grava aqui e responde 200.
-- Acesso somente via service role (RLS ligada, sem policies, sem grants para anon/authenticated).
CREATE TABLE IF NOT EXISTS public.orphan_payments (
  payment_id text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'asaas',
  amount numeric(12,2) NOT NULL DEFAULT 0,
  reason text NOT NULL,
  raw_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
ALTER TABLE public.orphan_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.orphan_payments FROM anon, authenticated;
