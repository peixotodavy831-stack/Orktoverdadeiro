# Etapa local concluída em 13/11/2026

As pendências locais descritas no histórico abaixo foram concluídas. Relatório vigente: docs/09_EXECUTION/WIA_HARDENING_FINAL_2026-11-13.md. Evidência consolidada: WIA_HARDENING_RESULT.json. Acesso recuperado pela CLI oficial: migração e Edge v38 publicadas no staging, Preview atualizado e saúde 200 conferidos. E2E autenticado/Gemini permanece NOT_VERIFIED. Evidência atual: staging-release-verification.json; seções abaixo preservam o histórico.

---

# Atualização de 13/11/2026 — continuação

A seção anterior, preservada abaixo como histórico, foi parcialmente superada pelas correções desta continuação. A missão ainda não está concluída.

- Migração criada pela CLI: supabase/migrations/20261113143102_wia_atomic_completion.sql. Não aplicada remotamente. Conclusão de run/eventos/usage/tools/ação/auditoria/replay/Pulso atômica; replay com payload diferente recusado.
- Recuperação service-only, em lotes de até 50 runs abandonados por workspace, mantém unknown e não repete inferência. Invocação sob demanda no gateway; sem scheduler novo.
- Admissão de requisições serializada por ator/workspace no SQL; replays não são contados novamente no limite por minuto.
- PREPARE_WIA_T0 compartilha ciclo com fingerprint e resposta persistida; a rota principal Express usa PREPARE_WIA_REQUEST em todos os ambientes e rejeita fatos de execução enviados pelo cliente.
- Banco PostgreSQL 17.12 local descartável: PASS nas 55 migrações e asserções de segurança, proveniência, rollback por falha real injetada na auditoria, repetição, divergência de payload, suspensão, ator cruzado e recuperação. Evidência: postgres/migration-replay-20261113T144247657Z-1f069e53/result.json. Cluster encerrado e removido pelo wrapper seguro.
- Regressão completa local: 448/448 testes principais e 110/110 testes auxiliares passaram. Depois disso, teste adicional do payload forjado na rota web passou (provenance-http-test.log). 53/53 testes HTTP/gateway passaram após consolidação. Typecheck, Edge e build passaram. Busca de secrets: 959 arquivos, zero findings/blockers.
- Arquivos adicionais: migração acima; supabase/tests/assert_readiness.sql (allowlist/contagem da rotina nova, mantendo ACL/search_path obrigatórios); supabase/tests/assert_wia_request_provenance.sql (injeção de falha e recuperação); shared/wia-request.ts; Edge index.ts; backend/operational-routes.ts; testes HTTP/gateway/Gemini; docs/WIAOS-IMPLEMENTATION.md.

Acesso remoto rechecado após o proprietário responder pronto: conector mostra somente o projeto dlxsakabwtpdimolsmgd da conta grupocoller e retorna erro de permissão em ghrjongiodziasupakrk e qneqljlphgkptebsaonb. Inventário e E2E hospedados continuam NOT_VERIFIED; não foi usado o projeto de outra conta como substituto.

Pendências locais reais: migrar /api/wia/decide (restrito a development) e interpretação de relatórios; terminar testes de concorrência em conexões PostgreSQL independentes e binding de aprovação à versão revisada; atualizar inventário de ambientes quando acessível. Nenhuma funcionalidade pendente foi marcada concluída. Nenhuma produção, deploy, push, merge ou secret remoto foi alterado.

READY_FOR_PRODUCTION_CANDIDATE = NO

---

## Histórico da primeira etapa

# WIA/WiaOS — progresso da auditoria em 13/11/2026

Estado geral: IMPLEMENTED parcial; missão ainda incompleta. READY_FOR_PRODUCTION_CANDIDATE = NO.

## Diagnóstico e alterações desta etapa

Branch feat/orkto-real-system-2027, baseline a8dfa4c7f4f7c566f7a46ce82e1d2e26f15aa43e. As alterações anteriores constam em WIA_HARDENING_BASELINE.md e foram preservadas. Nenhum deploy, push, merge, secret remoto, dado remoto ou migração remota foi alterado nesta etapa.

- backend/core-mutation-client.ts: PREPARE_WIA_REQUEST e PREPARE_WIA_T0 exigem chave idempotente estável do cliente, sem gerar uma chave nova quando ausente. Outros comandos conservam seu contrato.
- src/components/wia/WiaContactPage.tsx: envia o UUID da mensagem como cabeçalho idempotente. O endpoint legado ainda tem limitações; isso não comprova funcionamento hospedado desse componente.
- supabase/functions/orkto-core-mutations/_shared/wia-request.ts: preserva categorias sanitizadas de configuração/tarifa/franquia ao falhar; verifica o resultado da gravação de Pulso unknown e retorna erro quando não confirmado. A operação permanece running para investigação, sem retry automático de inferência. Reconciliação automática ainda não implementada.
- tests/core-mutation-client.test.ts, tests/core-http-tenant-integration.test.ts, tests/wia-trusted-gemini.test.ts: ajustam chamadas à chave obrigatória e verificam recusa antes do transporte e falha de persistência sem sucesso falso.
- docs/WIAOS-IMPLEMENTATION.md: cabeçalho vigente diferencia fluxo confiável hospedado, legado e pendências. Não se deve seguir instruções históricas de fallback simulado.

## Verificação local

- Typecheck npm run lint: PASS (código de saída 0).
- npm run lint:edge: PASS (código de saída 0).
- Secrets: PASS, 844 arquivos, zero findings/blockers.
- Build: PASS fora do sandbox, APP_ENV/VITE_APP_ENV development e origem HTTPS fictícia de build. É build local; não equivale ao Preview autenticado.
- 447 testes principais: PASS. Na etapa auxiliar do mesmo runner, 107/110 passaram; dois erros citavam Chromium ausente e outro falhou na classificação de deadline. Chromium headless foi instalado; repetição dos três arquivos PASS: 8/8, incluindo os três cenários anteriormente falhos (browser-rerun.log). O comando test:all inicial terminou com erro; a repetição dirigida resolveu as três falhas, sem desativar testes.
- 27 testes focados de WIA/gateway: PASS, incluindo o novo cenário de Pulso ambíguo adicionado após a execução dos 447 testes.
- git diff --check: PASS.
- Replay PostgreSQL 17, migrações, RLS em banco local real, Gemini real e E2E autenticado hospedado: NOT_VERIFIED nesta etapa.

Os logs locais estão nesta pasta e podem estar ignorados pelo Git. Os testes HTTP usam gateway/PostgREST e provedores fictícios; não comprovam transações ou RLS remotas.

## Critérios e trabalho restante

| Critério | Estado | Evidência / próxima ação |
|---|---|---|
| Execução confiável | Parcial | Edge rejeita START/COMPLETE públicos; consolidar a rota development que ainda os chama |
| Idempotência | Parcial TESTED | Chave obrigatória no transporte; PREPARE_WIA_T0 ainda precisa do ciclo com fingerprint |
| Auditoria | Parcial | Conclusão SQL reúne run/evento/usage/ações/audit; Pulso ainda é transação separada |
| Multitenancy | TESTED local / hospedado NOT_VERIFIED | Testes A/B com doubles; repetir contra PostgreSQL real e usuários autenticados |
| Aprovação | Parcial | Gateway existente; revisar binding de payload/versão/validade e falhas transacionais em banco real |
| Staging | NOT_VERIFIED para mudanças atuais | Nenhum deploy desta etapa; inventário anterior não valida o código atual |
| Produção | NOT_VERIFIED | Nenhuma alteração aplicada; divergência histórica exige revisão de versões antes de qualquer promoção |

Prioridades: (1) concluir Pulso/run/audit em uma transação e adicionar recuperação de runs abandonados sem repetir inferência; (2) consolidar PREPARE_WIA_T0 com fingerprint; (3) consolidar rota local, chat legado e interpretação de relatórios; (4) replay PG17 e testes concorrentes com falhas de audit e acesso cruzado; (5) inventário completo e evidências hospedadas sob autorização própria.

Nenhuma migração foi criada ou aplicada nesta etapa. A tentativa de obter CLI via npx foi cancelada sem gerar arquivo. Não há ordem de implantação aprovada. Model Registry fast/standard/deep, limites comerciais e memória existente foram preservados.

READY_FOR_PRODUCTION_CANDIDATE = NO
