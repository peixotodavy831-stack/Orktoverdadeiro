# ORKTO staging release — 2026-11-16

## Status

**Local build: PASS. Staging database migration: APPLIED and verified. Vercel deployment: BLOCKED.**

Target scope was limited to Vercel project `orkto-staging` and Supabase project `ghrjongiodziasupakrk`. Vercel SSO protection was verified enabled (`all_except_custom_domains`) and was not changed. Production was not targeted.

## Staging migration

The repository migration ledger and staging ledger had 51 unmatched versions in each direction. Instead of repairing or rewriting the remote ledger, a temporary CLI workdir was assembled from the 56 migration sources stored in `supabase_migrations.schema_migrations`. The CLI then reported 56/56 applied versions matched and one pending local migration.

`supabase db push --dry-run` listed only `20261115235642_wia_task_conversation_link.sql`. That migration was applied to staging. A read-only database query then confirmed:

- 57 migration records; latest version `20261115235642`.
- `public.orkto_tasks.conversation_id` exists.
- `public.orkto_wia_decide_command(uuid,uuid,uuid,text,uuid,text)` references `conversation_id`.

The temporary reconciled workdir was under the Windows temp directory; no prior remote version was marked reverted or applied manually.

## Local validation

- `npm run readiness:build` — PASS; isolated build/runtime smoke passed and the tracked `dist` directory remained unchanged.
- `npm run lint` — PASS.
- `npm run lint:edge` — PASS.
- `npm run test:all` — PASS, 471 application tests and 110 readiness tests (581 total).
- `npm run readiness:secret-scan` — 0 blockers; 2 review findings were public Supabase anon configuration markers.

## Vercel deployment

236 source files (4,019,783 bytes) were uploaded to the connected Vercel team through the deployment file API. `.env` files, tests, and local output artifacts were excluded. No deployment was created: `POST /v13/deployments` returned HTTP 402 `resource_creation_blocked` with the team fair-use limit message.

The mapped CLI fallback was tried for the same team and project, but the installed Vercel CLI failed while loading the account (`TypeError: fetch failed`). The latest deployment therefore remains `dpl_DVzRdnXqX7t4szLEmUHNHfWTgquq` (`READY`); it does not contain this local release.

No billing/plan setting, SSO setting, production deployment, GitHub push, or real WhatsApp message was changed or attempted.

## Preview and remaining gate

The current isolated local build is available at `http://127.0.0.1:4190/`. It uses a synthetic Supabase key and intentionally disables authentication; it is for visual inspection only. The stale password-form preview on port 4188 was stopped.

To finish the hosted release, the Vercel team owner must resolve the team fair-use block. After that external gate is cleared, create and inspect a new Preview deployment from this local source, then verify the Google pilot flow and authenticated product routes. WhatsApp provider delivery also remains unverified; no recipient-specific send was authorized.
