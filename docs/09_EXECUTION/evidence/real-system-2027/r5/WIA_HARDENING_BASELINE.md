# ORKTO WIA/WiaOS Hardening — Baseline

**Date:** 2026-11-12  
**Branch:** `feat/orkto-real-system-2027`  
**HEAD:** `a8dfa4c7f4f7c566f7a46ce82e1d2e26f15aa43e`

## Repository state before hardening changes

The checkout already contained uncommitted work. All of it is pre-existing and is being preserved:

`backend/core-mutation-client.ts`, `backend/operational-routes.ts`, `backend/wiaos/model-provider.ts`, `docs/09_EXECUTION/ORKTO_REAL_SYSTEM_NEXT.md`, `docs/09_EXECUTION/ORKTO_REAL_SYSTEM_R4.md`, `src/product/api.ts`, `src/product/screens/wia-runtime-status.tsx`, `supabase/functions/orkto-core-mutations/_shared/wia-gemini.ts`, `supabase/functions/orkto-core-mutations/_shared/wia-request.ts`, `supabase/functions/orkto-core-mutations/index.ts`, `tests/core-http-tenant-integration.test.ts`, `tests/core-mutation-client.test.ts`, `tests/visual/harness.tsx`, `tests/wia-trusted-gemini.test.ts`, `tests/wiaos.test.ts`, `docs/05_ENGINEERING/WIA_CADERNO_DIGITAL.md`, `docs/09_EXECUTION/evidence/real-system-2027/r4/google-browser-rejection.json`, `docs/09_EXECUTION/evidence/real-system-2027/r4/manual-google-login-owner-report.json`, `tests/fixtures/wia-notebook-v1.json`, and `tests/wia-notebook.test.ts`.

No `AGENTS.md` was found in this checkout or its parent workspace.

## Architecture found in source

- The React WIA workspace calls Express `POST /api/wia/route-agent`.
- Staging and production routes delegate to the authenticated Supabase Edge Function `orkto-core-mutations` using `PREPARE_WIA_REQUEST`; deterministic requests use `PREPARE_WIA_T0`.
- The Edge Function validates the caller JWT, pilot, active workspace membership, role, plan and WIA feature before using the service-role client. Gemini output is treated as a draft; T0 reads are bounded and tenant-scoped.
- The database is the persistence source of truth. `orkto_wia_claim_request` binds an idempotency trace to the input fingerprint; `orkto_wia_finish_request` records run result data through service-role-only RPCs. Core SQL writes runs, events, model usage, tool calls, approvals/actions, and audit rows in one transaction.
- `backend/wiaos/` contains the existing Model Registry/Router, Tool Registry, WiaService, T0 tools, chat context, efficiency controls and response pipeline. No parallel WIA is being introduced.

## Initial findings to verify

1. `backend/operational-routes.ts` retains a development branch that calls `START_WIA_RUN` and `COMPLETE_WIA_RUN`; the current Edge command parser accepts `PREPARE_WIA_REQUEST` and `PREPARE_WIA_T0`, but not those public command names. Confirm whether this is a broken legacy route and replace it with one trusted flow if needed.
2. The SQL completion RPC accepts decision, usage, tool-execution and source-reference JSON from its caller. Direct browser execution is denied by grants; verify remote ACLs and every server caller. The trust boundary must stay server-only.
3. SQL completion writes the run, event, usage, tool calls, action and audit within one database transaction. Verify request/session chat persistence, failures and replay behavior around that transaction.
4. `docs/WIAOS-IMPLEMENTATION.md` contains older statements about simulated fallback that conflict with the current fail-closed Model Registry. Update the source-of-truth documentation after the active/legacy paths are confirmed.
5. Supabase Edge Function v37 is active in staging with JWT verification enabled from the prior staging-only repair. This hardening task will not deploy or change production.

## Existing commands and tests

`package.json` defines `npm run test:all`, `npm run test:wiaos`, `npm run test:t0`, `npm run lint` (TypeScript no-emit), `npm run lint:edge`, `npm run build`, `npm run readiness:secret-scan`, `npm run readiness:migrations`, and staging integration commands. Baseline and final results will be recorded separately; local doubles will not be described as hosted E2E.

## Scope boundary

This audit may read staging and production configuration for comparison. It will not mutate production, apply production migrations, alter secrets, deploy, push or merge. Staging changes are also out of scope for this hardening run; the temporary trial, tariff and Pulso grant made in the preceding task remain time-limited and are not extended here.
