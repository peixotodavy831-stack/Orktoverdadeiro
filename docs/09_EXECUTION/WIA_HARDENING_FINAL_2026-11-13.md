# ORKTO WIA/WiaOS — relatório final de engenharia local

## Atualização hospedada em 14/11/2026

Esta atualização substitui os estados históricos de acesso/publicação abaixo: acesso CLI ao staging foi confirmado; a migração nova foi aplicada anteriormente e o Gemini real respondeu com persistência/auditoria confirmadas (flash-lite-success-verification.json). A interface foi convertida em chat contínuo e publicada no mesmo endereço https://orkto-staging-wia-peixoto.vercel.app/, deployment dpl_DVzRdnXqX7t4szLEmUHNHfWTgquq, Edge v43 ACTIVE com JWT. Raiz/readiness 200 e API sem sessão 401. Nenhuma alteração de produção.

Mantidos compositor e marca WIA; adicionados conversa contínua, histórico, nova conversa, cópia e detalhes. Deduplicação usa o ID de execução persistido. Respostas comuns não exigem aprovação; propostas/ações continuam revisadas. Validação: suíte principal 460/460 antes da correção final de conciliação, regressão final 42/42, auxiliares 110/110, typechecks/build e seis cenários locais de navegador passaram. A nova UI autenticada hospedada não foi observada porque o navegador estava minimizado e as ferramentas de controle falharam. Não houve nova geração Gemini nesta publicação. Matriz hospedada A/B, aprovações e relatórios continuam pendentes; prontidão para produção NO. Evidência atual: docs/09_EXECUTION/evidence/real-system-2027/r5/WIA_CHAT_UI_RESULT_2026-11-14.json.

Data: 13/11/2026. Branch: feat/orkto-real-system-2027. HEAD preservado: a8dfa4c7f4f7c566f7a46ce82e1d2e26f15aa43e.

**Resultado: correções locais IMPLEMENTED e TESTED. Migração e Edge publicadas no staging em 13/11/2026. Uma conversa sintética autenticada com Gemini Flash-Lite foi confirmada em staging; matriz hospedada completa permanece pendente. READY_FOR_PRODUCTION_CANDIDATE = NO.**

## Falha real observada após login

Em 13/11 às 22:27 UTC, a execução `337f2ee2-26da-41fc-83d0-8519fc1f0b00` chegou ao Gemini e foi interrompida aos 15 segundos: `provider_timeout`. O run ficou failed e os 1.000 milipulsos reservados ficaram unknown, preservados. Isso confirma falha do teste autenticado, não prontidão. O ajuste subsequente aumenta o limite do provedor para 40s, do gateway para 50s e da função Vercel para 60s, sem retry automático; propaga MODEL_TIMEOUT para a interface. Regressão focada 29/29, typecheck e edge typecheck passaram. Novo teste real depende de autorização para mais 1 Pulso; o saldo anterior foi esgotado.

## Publicação de staging após login do proprietário

O login oficial da CLI restabeleceu acesso ao projeto `ghrjongiodziasupakrk`. Foram obtidas as 54 migrações remotas em diretório temporário isolado; somente `20261113143102_wia_atomic_completion.sql` foi aplicada, com SHA256 `fc5b68ec512d64305aaefdea01632997f99873329532a73d40f95a8f60cbc197`. Os corpos das quatro funções WIA anteriores coincidiam com a base local. Após a aplicação, os cinco corpos novos/substituídos coincidem com o arquivo testado, os três triggers estão presentes e não há grants de execução para anon/authenticated nessas funções.

A função `orkto-core-mutations` passou da versão 37 para 38, ACTIVE, com verificação JWT mantida. A auditoria de segurança ficou em seis avisos preexistentes, zero erros e nenhum aviso novo. O gate Gemini corresponde a ON e somente ao workspace `326864da-7e92-4cb6-a968-9a8411f312a8`; o secret existe, mas seu valor não foi lido.

Um primeiro Preview retornou `/api/ready` 200 e Supabase Auth reachable, porém a inspeção do JavaScript detectou que a configuração Google específica da branch não estava no build. Esse Preview foi substituído por outra publicação com `VITE_ORKTO_AUTH_MODE=google_pilot` no build e `ORKTO_AUTH_MODE=google_pilot` no servidor. URL final e verificações: `evidence/real-system-2027/r5/staging-release-verification.json`.

Os registros temporários de teste, tarifa e franquia vencem em `2026-11-13T22:16:46.965660Z`. Há 1.000 milipulsos anteriores em estado unknown, preservados. O proprietário autorizou e foi aplicada a renovação até 14/11/2026 às 19:22:26 BRT, com auditoria e readback remoto: versão 3, franquia total mantida em 2.000 milipulsos, ledger anterior unknown mantido e 1.000 milipulsos restantes. O POST sem sessão com Origin do Preview retornou 401 ORKTO; não houve bypass de autenticação da aplicação. Não houve chamada de inferência neste release. Produção não foi alterada. As seções abaixo descrevem a etapa local e o inventário histórico anterior à restauração do acesso.

## Resultado hospedado atualizado às 20h23 BRT

Chat real no endereço fixo https://orkto-staging-wia-peixoto.vercel.app/ confirmado. Trace bd475f00-43b7-4ec9-83e7-afd26cc59219, Gemini3.5Flash-Lite live, 311tokens, run1263ms, uma gravação de uso/auditoria/decisão, mensagens persistidas conferidas e1Pulso liquidado. Restam19Pulsos de teste até14/11 às19h22 BRT. Modelo selecionado explicitamente, sem fallback. O Google respondeu ao diagnóstico GET/POSTsemgeração em155ms. A configuração de retorno OAuth que apontava ao Preview antigo foi corrigida; demais configurações/credenciais preservadas. Mais detalhes no contrato vigente docs/WIAOS-IMPLEMENTATION.md e flash-lite-success-verification.json. As seções antigas de acesso negado, provider timeout e publicação são históricas. Prontidão completa de produção continua NO.

## Diagnóstico e correções

O baseline e as alterações que já existiam estão registrados em evidence/real-system-2027/r5/WIA_HARDENING_BASELINE.md. O checkout foi preservado; não houve commit, push ou merge. A publicação posterior de staging está registrada acima.

1. A rota principal ainda tinha um caminho de desenvolvimento que chamava comandos públicos já rejeitados pelo Edge. Todos os ambientes agora usam PREPARE_WIA_REQUEST. PREPARE_WIA_T0 compartilha o ciclo com fingerprint e replay persistido. O cliente não envia conclusão, decisão, uso ou resultado de ferramenta.
2. /api/wia/decide ainda fazia inferência e gravações independentes. Tornou-se um endpoint de compatibilidade do mesmo gateway, com identidade, plano, membership, contexto e persistência controlados pelo servidor. Histórico enviado pelo navegador é rejeitado; histórico persistido permanece isolado por ator e sessão.
3. O contexto comercial existente foi extraído para shared/wia-context.ts, sem nova camada de memória. Referências e entidades relacionadas são verificadas dentro do workspace. Seleção de memórias preserva origem/confiança/validade; contexto do modelo tem teto de 10 memórias, 4.000 caracteres por item e 12.000 no total, com indicação de cobertura parcial.
4. Relatórios usavam gravações separadas. PREPARE_WIA_REPORT agora usa o mesmo runtime, lê as métricas no servidor e grava interpretação, run, usage, auditoria e Pulso numa transação. O snapshot/versionamento é conferido no SQL. As métricas e os metadados calculados não podem ser alterados no mesmo relatório; uma correção deve gerar nova versão. O texto é identificado como interpretação/rascunho, sem alterar métricas.
5. Pulso era liquidado antes da conclusão/auditoria. Agora a liquidação ocorre dentro de orkto_wia_finish_request. Falha de auditoria reverte o conjunto inteiro. Replay com conclusão diferente é recusado. Resultado externo ambíguo não provoca reembolso nem repetição automática de inferência.
6. Runs abandonados são recuperados em lotes por workspace após 10 minutos, com auditoria e consumo unknown. A recuperação é chamada sob demanda pela Edge; não foi criado scheduler externo.
7. A admissão concorrente usa lock transacional por ator/workspace. A mesma chave não gasta novamente o orçamento de admissão. PREPARE exige chave estável do cliente.
8. Aprovações ficam ligadas a conteúdo imutável: payload, operação, tenant e demais fatos revisados não podem ser trocados depois da criação. Revisão exige novo ID. Validade padrão de 24 horas para ações WIA e tarefas Inbox; prazos explícitos anteriores da Inbox são preservados. Ação WIA expirada pode ser rejeitada, mas não aprovada. Replay de execução já confirmada não cria outra tarefa.

## Migração e arquivos

Migração nova, criada pela CLI e aplicada somente no staging: supabase/migrations/20261113143102_wia_atomic_completion.sql. Migrações históricas foram preservadas. A migração substitui funções governadas existentes, adiciona recuperação e proteções de conteúdo/snapshot/validade; não amplia grants de navegador.

Principais arquivos desta continuação:

- backend/core-app.ts, backend/core-mutation-client.ts, backend/operational-routes.ts.
- supabase/functions/orkto-core-mutations/index.ts e _shared/wia-request.ts, wia-context.ts, wia-gemini.ts.
- src/components/ReportsPage.tsx, src/components/wia/WiaContactPage.tsx, src/product/screens/wia-workspace.tsx, src/product/types.ts.
- supabase/tests/assert_wia_request_provenance.sql, assert_wia_hardening.sql, assert_readiness.sql, wia-concurrency.mjs.
- scripts/validate-migrations-local.ps1: parâmetro opcional para executar testes concorrentes antes de encerrar o cluster descartável.
- tests/core-http-tenant-integration.test.ts, tests/core-mutation-client.test.ts e tests/wia-trusted-gemini.test.ts.
- docs/WIAOS-IMPLEMENTATION.md: contrato vigente, estados e ordem de publicação.

Mudanças anteriores de mensagens de erro Gemini, caderno digital e demais arquivos do baseline foram mantidas. Não se trata de um fine-tuning ou de treinamento real novo do modelo.

## Verificação final

| Verificação | Resultado | Evidência |
|---|---|---|
| Testes principais | PASS 450/450 | r5/r6-final-tests.log |
| Testes auxiliares do mesmo runner | PASS 110/110 | r5/r6-final-tests.log |
| Chat, relatórios e contexto, rodada focada | PASS 63/63 | r5/r6-focused-final.log |
| Typecheck / Edge | PASS / PASS | r5/r6-final-lint.log e r6-final-edge.log |
| Build | PASS local, ambiente development e origem HTTPS fictícia | r5/r6-final-build.log |
| Secrets | PASS, zero achados | r5/r6-final-secrets.log |
| git diff --check | PASS | executado após alterações |
| Replay PostgreSQL 17.12 | PASS 55 migrações | r5/r6-release-postgres/migration-replay-20261113T153410429Z-25a0855f/result.json |
| Segurança, RLS, aprovação, privacidade, rollback, relatório e recuperação | PASS em PostgreSQL local | mesmo result.json, securityStatus PASS |
| Concorrência em conexões independentes | PASS | r5/r6-release-pg.log; mesma requisição, payload divergente, conclusão e aprovação |

Na corrida de conclusão/aprovação houve exatamente um registro de usage, um Pulso consumed e uma tarefa interna. A falha de auditoria foi injetada no banco real e comprovou rollback; não foi apenas uma falha simulada de um cliente HTTP. O cluster de fixtures foi encerrado e removido pelo wrapper. O build emite aviso de tamanho de chunks; isso não impede compilação.

Os testes de navegador e provedores usam fixtures locais. Não são E2E de staging, inferência Gemini real, teste de WhatsApp nem validação de produção. Falhas intermediárias foram registradas e corrigidas; apenas as rodadas finais acima são usadas como evidência.

Artefato consolidado: evidence/real-system-2027/r5/WIA_HARDENING_RESULT.json. Alguns logs são ignorados pelo Git; os relatórios JSON e este documento preservam os resultados essenciais.

## Ambientes e paridade

| Componente | Staging | Produção | Divergência / ação necessária |
|---|---|---|---|
| Projeto alvo | ghrjongiodziasupakrk, acesso recusado | qneqljlphgkptebsaonb, acesso recusado | Conector atual lista somente dlxsakabwtpdimolsmgd; não foi usado como substituto |
| Edge, migrações, schema, RLS e RPCs atuais | NOT_VERIFIED | NOT_VERIFIED | Inventariar com a conta que possui os dois projetos |
| Secrets | NOT_VERIFIED, sem valores lidos | NOT_VERIFIED, sem valores lidos | Conferir apenas nomes/presença e configuração no ambiente autorizado |
| Vercel e SHA publicado deste trabalho | Não publicado | Não publicado | Nenhum deploy desta missão; checkout contém alterações sem commit |
| Migração nova | Não aplicada | Não aplicada | Revisar dependências e histórico remoto antes de aplicação autorizada |
| Gemini autenticado e custo real | NOT_VERIFIED | NOT_VERIFIED | Sem nova chamada de provedor nesta missão |

O acesso foi conferido novamente depois de o proprietário informar reconexão. A conta visível ao conector ainda não dá acesso aos refs ORKTO. Configuração observada em auditorias anteriores não é tratada como versão atual confirmada.

## Ordem de continuação no ambiente hospedado

1. Restaurar o acesso do conector à conta/projetos corretos e capturar inventário atual de migrações, functions, schema, policies, RPCs, nomes de secrets e deployments/SHA, sem expor valores secretos.
2. Comparar o inventário com o checkout; contagens iguais não comprovam paridade. A nova migração depende das migrações anteriores locais, inclusive ledger Pulso, relatórios, histórico de chat e gateway.
3. Sob autorização de publicação, aplicar em staging a migração revisada, publicar Edge correspondente e backend/frontend correspondentes. Não publicar apenas a Edge: ela depende da conclusão SQL nova. Nenhuma promoção automática de produção.
4. Executar E2E autenticado A/B: consulta, proposta, aprovação/rejeição, replay, revogação de membro, falha e recuperação. A inferência real depende do gate de workspace, Gemini permitido, tarifa/franquia aprovadas e autorização de consumo vigente.
5. Registrar os resultados como STAGING_VALIDATED apenas se comprovados. Produção permanece sem alteração até revisão específica e evidência dos critérios de release.

## Critérios

| Critério | Estado | Evidência / limite |
|---|---|---|
| Execução confiável | TESTED local | Chat, T0 e relatório pelo mesmo gateway; SQL service-only |
| Idempotência | TESTED local | Fingerprint, replay e corridas reais PostgreSQL |
| Auditoria | TESTED local | Transação única e falha injetada com rollback |
| Multitenancy | TESTED local | Contratos A/B, membership suspensa e RLS; hosted não verificado |
| Aprovação | TESTED local | Conteúdo imutável, validade, papel, replay e corrida |
| Staging | NOT_VERIFIED | Acesso recusado; sem publicação destas mudanças |
| Produção | NOT_VERIFIED / não alterada | Nenhuma alteração ou deploy |

As pendências de chat legado, relatórios e concorrência/aprovação foram concluídas e verificadas localmente. O bloqueio restante é de acesso e validação/publicação hospedada. O Model Registry fast/standard/deep, os preços, os limites comerciais de créditos e a memória existente foram preservados. Recuperação sob demanda não equivale a um serviço de recuperação agendado.

READY_FOR_PRODUCTION_CANDIDATE = NO
