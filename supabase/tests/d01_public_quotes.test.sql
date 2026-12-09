-- D-01: public.public_quotes nao pode ser lida por anon/authenticated (view removida).
-- Todos os fixtures sao revertidos (ROLLBACK).
BEGIN;
DO $test$
BEGIN
  IF to_regclass('public.public_quotes') IS NOT NULL THEN
    IF has_table_privilege('anon', 'public.public_quotes', 'SELECT')
       OR has_table_privilege('authenticated', 'public.public_quotes', 'SELECT') THEN
      RAISE EXCEPTION 'D-01: public_quotes ainda legivel por anon/authenticated';
    END IF;
  END IF;
END $test$;
ROLLBACK;
