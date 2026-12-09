#!/usr/bin/env bash
# Valida as migracoes do zero (e a idempotencia das novas) em um Postgres temporario
# e executa supabase/tests/*.test.sql (retention.test.sql exige dados reais em profiles e nao roda aqui).
# Requer binarios do PostgreSQL (initdb, pg_ctl, psql). Se for root, usa o usuario `postgres`.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(dirname "$(ls /usr/lib/postgresql/*/bin/initdb | sort -V | tail -1)")}"
WORK="$(mktemp -d)"; DATA="$WORK/data"; PORT="${PGPORT:-55432}"; SOCK="$WORK"
run() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$WORK"
cleanup() { run "$PGBIN/pg_ctl" -D "$DATA" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
run "$PGBIN/initdb" -U postgres -D "$DATA" >/dev/null
run "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $SOCK -c listen_addresses=''" -w start >/dev/null
PSQL() { run "$PGBIN/psql" -X -q -h "$SOCK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 "$@"; }
PSQL -d postgres -c "create database orkto"
# Copias legiveis pelo usuario postgres (sem pg_cron, que nao existe no Postgres puro).
cp -r "$ROOT/supabase" "$ROOT/supabase-schema.sql" "$WORK/"; chmod -R a+rX "$WORK"
sed -i '/CREATE EXTENSION IF NOT EXISTS pg_cron/d' "$WORK/supabase/migrations/"*.sql
PSQL -d orkto -f "$WORK/supabase/tests/local_bootstrap.sql"
PSQL -d orkto -c "create extension if not exists pgcrypto"
PSQL -d orkto -f "$WORK/supabase-schema.sql"
# Ordem correta de aplicacao do zero (ver docs/MIGRACOES.md).
ORDER="20260822_proposals 20260905_harden_proposals 20260906_harden_billing_and_profiles 20260908_quote_retention 20260908_quote_retention_cleanup 20260908_launch_hardening 20260918_orkto_conversations_and_messages 202609250001_wiaos_model_usage"
for m in $ORDER; do echo "apply $m"; PSQL -d orkto -f "$WORK/supabase/migrations/$m.sql"; done
for f in "$WORK"/supabase/migrations/2026120*.sql "$WORK"/supabase/migrations/20261[12]*.sql; do
  [ -e "$f" ] || continue; echo "apply $(basename "$f")"; PSQL -d orkto -f "$f"
done
# Idempotencia: reaplicar as migracoes novas (2026-12+) nao pode falhar.
for f in "$WORK"/supabase/migrations/2026120*.sql "$WORK"/supabase/migrations/20261[12]*.sql; do
  [ -e "$f" ] || continue; echo "re-apply $(basename "$f")"; PSQL -d orkto -f "$f"
done
for t in "$WORK"/supabase/tests/*.test.sql; do echo "test $(basename "$t")"; PSQL -d orkto -f "$t"; done
echo "OK: migracoes e testes passaram"
