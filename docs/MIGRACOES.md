# Migracoes do banco (Supabase/Postgres)

Fonte: revisao de codigo, achado D-03. As migracoes existentes **nao foram renomeadas** (podem ja estar
aplicadas em producao); este documento fixa a ordem correta e o que e seguro reaplicar.

## Ordem de aplicacao do zero (banco vazio)

`supabase db push` ordena por nome de arquivo. A ordem lexicografica **nao e a correta** para as tres
migracoes `20260908_*` (ver aviso abaixo), por isso em banco novo aplique manualmente, nesta ordem
(SQL Editor ou `psql -f`):

| # | Arquivo | Idempotente? | Observacao |
|---|---------|--------------|------------|
| 0 | `supabase-schema.sql` | Parcial | Tabelas/indices com `IF NOT EXISTS`; as `CREATE POLICY` NAO sao idempotentes (falham ao reaplicar). Rodar uma unica vez. |
| 1 | `20260822_proposals.sql` | Sim | `IF NOT EXISTS`, `DROP POLICY/TRIGGER IF EXISTS`. |
| 2 | `20260905_harden_proposals.sql` | Sim | |
| 3 | `20260906_harden_billing_and_profiles.sql` | Sim | |
| 4 | `20260908_quote_retention.sql` | **Nao** | `CREATE TABLE`, `CREATE TRIGGER`, `CREATE POLICY` sem guarda. Cria `payment_records` e `quote_extensions`. |
| 5 | `20260908_quote_retention_cleanup.sql` | **Nao** | `CREATE POLICY` e `cron.schedule` sem guarda; exige a extensao `pg_cron`. |
| 6 | `20260908_launch_hardening.sql` | Sim | **Depende de `payment_records`/`quote_extensions` criadas no passo 4.** |
| 7 | `20260918_orkto_conversations_and_messages.sql` | **Nao** | `CREATE POLICY` sem guarda. |
| 8 | `202609250001_wiaos_model_usage.sql` | **Nao** | `CREATE POLICY` sem guarda. |
| 9 | `202612090001_drop_public_quotes_view.sql` | Sim | D-01. |
| 10 | `202612090002_harden_orkto_inbox_writes.sql` | Sim | D-02: revoga escrita direta de `authenticated`; audit append-only. |
| 11 | `202612090003_messages_external_event_per_conversation.sql` | Sim | D-05: unicidade de `external_event_id` por conversa. |
| 12 | `202612090004_waitlist.sql` | Sim | D-04. |
| 13 | `202612090005_performance_indexes.sql` | Sim | D-07. |
| 14 | `202612090006_delivery_outbox_and_channel_connections.sql` | Sim | Fase B (somente schema). |

Em um banco que ja recebeu as migracoes antigas em producao, basta aplicar os passos 9 a 14 (todos idempotentes).

## Aviso: tres arquivos com a versao `20260908`

`20260908_launch_hardening.sql`, `20260908_quote_retention.sql` e `20260908_quote_retention_cleanup.sql`
tem o mesmo prefixo numerico. A CLI do Supabase usa o prefixo como versao unica em
`supabase_migrations.schema_migrations`, entao `supabase db push` em banco novo falha por versao
duplicada; alem disso, em ordem alfabetica `launch_hardening` roda antes de `quote_retention` e altera
`payment_records`/`quote_extensions`, que so existem depois. Por isso:

- nao use `supabase db push` do zero com esse conjunto; aplique na ordem da tabela acima;
- nao renomeie os arquivos enquanto nao houver certeza do que `schema_migrations` registra em producao
  (verifique com `select version, name from supabase_migrations.schema_migrations order by 1`);
- as migracoes novas (`202612090001+`) tem versoes unicas e crescentes e ficam depois de todas as antigas.

## Validacao automatizada

`supabase/tests/run-local.sh` sobe um Postgres temporario, simula roles/`auth`/`storage` minimos do
Supabase, aplica tudo na ordem acima, reaplica as migracoes novas (idempotencia) e executa
`supabase/tests/*.test.sql`. Nao substitui a verificacao no banco real (`\dp`, `pg_policies`).
`supabase/retention.test.sql` exige ao menos uma linha em `profiles` e nao roda nesse ambiente.
