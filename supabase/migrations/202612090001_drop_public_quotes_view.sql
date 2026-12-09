-- D-01: public.public_quotes era uma view comum (dono postgres, sem security_invoker)
-- que expunha nome/telefone/e-mail/itens de orcamentos de todos os tenants a
-- qualquer cliente com a chave anon. Nenhum codigo (src/, backend/, api/) a consulta:
-- o acesso publico a propostas acontece pelas rotas /api/proposal/:slug/* com service role.
-- Idempotente: pode ser reaplicada sem erro.
DROP VIEW IF EXISTS public.public_quotes;
