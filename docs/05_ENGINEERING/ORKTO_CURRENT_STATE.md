# Evidence pointer — 2026-11-15

Execução local da auditoria promessa × realidade: [`ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md`](../09_EXECUTION/ORKTO_PROMISE_REALITY_EXECUTION_2026-11-15.md). Inclui a fatia local WhatsApp→WIA, remoção dos antigos botões falsos de pagamento/confirmação, testes sintéticos, correção de claims documentais e blockers legais/hospedados. Não é prova de deployment, E2E Meta/Supabase, cliente real ou prontidão para produção.

---

# Product Excellence evidence pointer — 2026-10-22

Somente na branch isolada `feat/orkto-product-excellence-2027`: fonte `7cd5ba7af72da5dba0f81494890b7754f2bc8f06`. [Matriz, provas locais e pendências externas](ORKTO_PRODUCT_EXCELLENCE_2026-10-22.md). PR #2 e ambientes remotos preservados. **READY_FOR_PRODUCTION_CANDIDATE=NO.** O ponteiro abaixo é histórico; não comprova o estado do novo código.

---

# Historical evidence pointer — 2026-10-15

Current state: [../ORKTO_CURRENT_STATE.md](../ORKTO_CURRENT_STATE.md). Authoritative gate matrix: [GOOGLE_ONLY_PILOT_CLOSURE_2026-10-15.md](GOOGLE_ONLY_PILOT_CLOSURE_2026-10-15.md). Staging 44/44 reconciled, migration 44 not reapplied. Runtime c9584fe / Preview dpl_5C2FZVYGJrgqixp5btBKKRh7XK9D unchanged. CI 91e6041 passed. Google OFF, admissions 0; real OAuth/A-B E2E NOT RUN. Current Site URL/redirect corrected; no privileged Preview variable names. One origin-unknown account and checkpoint preserved. BLOCKED_EXTERNAL_OWNER_ACCESS; no snapshot or production approval.

## Historical pointer — superseded

# Current evidence pointer — 2026-10-14

The concise state is [../ORKTO_CURRENT_STATE.md](../ORKTO_CURRENT_STATE.md). Current Google-only report: [GOOGLE_ONLY_PILOT_EXECUTION_2026-10-14.md](GOOGLE_ONLY_PILOT_EXECUTION_2026-10-14.md). Supabase staging `ghrjongiodziasupakrk` has 43/43 migrations, private admission gate enabled, Edge v24 and both pilot Auth Hooks enabled. Eighteen confirmed synthetic accounts were removed after a private typed checkpoint; one account with unverified origin remains unchanged. No real Google OAuth login has run.

The Vercel dashboard identifies `dpl_3SSydodNz7mo35tREw5SNTctxAE7` as READY Preview for `orkto-staging`, but SHA `0adfd2c` is documentation-only. The Google-only runtime requires its own committed candidate and Preview. Local current evidence is 211/211 application and 56/56 tooling tests, with lint/typecheck and isolated frontend/server builds/smoke passing; latest code changes still need updated CI. Provider settings could not be freshly re-read because the dashboard returned a loading skeleton; last recorded state was Email OFF/Google OFF. The preserved account's identity and ability to sign in remain unverified. Production untouched. `READY_FOR_PRODUCTION_CANDIDATE=NO`.

All following content is historical and must not be used as current staging counts or release evidence.

---

# ORKTO — estado atual comprovado no checkout

**Atualizado:** 27/09/2026 · **Branch:** `main` · **HEAD observado antes desta tarefa:** `0813a09` (`fix(wia): improve chat layout and provider status`).

Production Readiness v0.1 foi executada localmente em 27/09. O relatório [`ORKTO_PRODUCTION_READINESS_2026-09-27.md`](ORKTO_PRODUCTION_READINESS_2026-09-27.md) registra migrations, diferenças remotas, correções, build, limites ambientais e passos de staging. Estado segue sem aprovação para produção.

**Adendo 28/09/2026 — staging:** o projeto Supabase isolado `ghrjongiodziasupakrk` está ativo e recebeu 17/17 migrations do snapshot v02. Schema/RLS estrutural e negação anônima foram verificados; Auth sintético A/B, isolamento autenticado e browser E2E ainda não foram executados por falta de chave administrativa **de staging** e contas confirmadas. A árvore local ganhou guardrails de staging posteriores ao snapshot, com typecheck, 112/112 testes e build seguro aprovados, mas precisa de novo snapshot coerente antes de deploy. O checkout Vercel continua vinculado ao projeto de produção `orkto`; não publicar dele. Evidência e limites: [`ORKTO_STAGING_VALIDATION_2026-09-28.md`](ORKTO_STAGING_VALIDATION_2026-09-28.md). As seções históricas abaixo não comprovam estado atual do staging.

## Escopo e confiança

Esta é uma leitura de código/configuração do checkout em 26/09/2026, complementada pelo [`ORKTO-REPOSITORY-STATE-2026-09-25.md`](../ORKTO-REPOSITORY-STATE-2026-09-25.md). Não é confirmação de deployment ou de estado remoto do Supabase/Vercel. Nesta continuação houve typecheck e testes locais; build e chamadas ao vivo de provider não foram executados.

Antes da edição desta documentação, o checkout já tinha alterações locais não commitadas em backend WIA, componentes/logo WIA e `src/main.tsx`, e protótipo não rastreado em `src/components/prototype/` com favicon WIA. Essas mudanças foram preservadas; o estado do navegador local não prova publicação.

Atualização desta rodada: para o status atual do pacote avançado e validações finais, consulte [`ORKTO_ADVANCED_CONVERGENCE_6_2026-09-27.md`](ORKTO_ADVANCED_CONVERGENCE_6_2026-09-27.md). Os blocos de convergências anteriores abaixo são registros históricos; o relatório 6 substitui o inventário avançado da Convergência 5, sem promover deployment nem estado remoto.

## Arquitetura observada

- **Frontend:** React 19 + Vite 6 + TypeScript + Tailwind 4; `src/App.tsx` concentra parte importante da navegação e estado do app.
- **Servidor:** Express/Node. `api/server.ts` e `server.ts` usam `backend/app-factory.ts`; `backend/core-app.ts` contém as rotas reais e lógica de domínio ainda extensa.
- **Dados/autenticação:** Supabase Auth/Postgres. Rotas protegidas validam Bearer token com `auth.getUser`. Algumas consultas server-side usam Service Role e exigem filtro explícito em cada query.
- **Tenant:** `TenantContext` existe, mas `createOwnerTenantContext` mapeia `tenantId` para o UUID do usuário. Não há membership de organização multiusuário concluído.
- **IA:** `/api/wia/decide` recebe mensagem e até 12 mensagens recentes; consulta contexto de propostas/perfil e pode usar quatro tools T0 de leitura. `ModelRegistry`/`ModelRouter` determinístico por classes fast/standard/deep mantém Gemini como provider padrão em produção, desenvolvimento e homologação; DeepSeek e OpenRouter (MiMo via model ID) exigem opt-in explícito. Credenciais futuras não trocam o provider; falhas não ativam fallback e nunca usam mock implicitamente.
- **Tools:** registry tipado, schemas, checagem de permissão, timeout, tenant e fontes: `get_sales_today`, `get_open_quotes`, `get_customer`, `get_customer_operational_context` (risco recente + memórias comerciais ativas) e `get_pending_approvals`. São read-only; a consulta contextual identifica o cliente por ID ou telefone exato e permanece limitada ao workspace autenticado.
- **Auditoria/uso:** decisão e tools são gravadas em `orkto_audit_log`; rotas WIA também tentam persistir `orkto_wia_runs`, `orkto_wia_events`, `orkto_wia_tool_calls` e ações na migration operacional; uso do modelo fica em `orkto_model_usage`. Inclui trace, classe, gateway, modelo, tokens e latência. Parte dessas gravações segue best-effort, então falha de auditoria/telemetria não é garantia de execução durável.
- **Flags/demo:** `createApiApp` monta core e só monta routes Inbox/Swarm legadas mediante `ORKTO_ENABLE_MOCK_ROUTES=true`, recusando essa configuração em runtime de produção. A UI/rotas demonstrativas ainda existem; testar exposição de cada ambiente antes de promover.
- **Canais/pagamentos/email/deploy:** Asaas, Resend e Vercel/Railway aparecem no README e no relatório datado; integração oficial WhatsApp Business não está fechada.
- **Migrations:** propostas, hardening de proposta/billing/perfis, retenção, conversas/mensagens, uso de modelo, financeiro e domínios operacionais estão em `supabase/migrations/`. O banco remoto foi inspecionado apenas em leitura; histórico/versionamento não coincide com os arquivos locais, portanto não há autorização nem caminho seguro para aplicar agora.

## Produto e UI observados

O app existente mantém fluxos de login/onboarding, dashboard, clientes, catálogo/serviços, orçamentos/propostas, cobrança/billing, analytics, inbox e WIA. Há uma rota WIA server-side e componentes WIA integrados. A qualidade de uso real, permissão e estado de produção precisa de validação de fluxo.

`src/components/prototype/` contém um fluxo demonstrativo isolado pela query `?prototype=hoje`, com dados/ações de demonstração e telas Hoje, Inbox, Negócios, registro e contato WIA. O protótipo não equivale a CRM/persistência operacional nem está integrado ao estado completo do app.

Busca de greeting em runtime encontrou apenas “Bom dia, Davy” estático no protótipo. Há `display_name` no perfil, mas saudação com hora local, fuso, fallback e preferência para desligar não foi encontrada como comportamento dinâmico confirmado.

## Financeiro interno — implementação local desta tarefa

- `backend/finance/finance-model.ts` centraliza premissas draft, validação e POK/Base/Favorável; projeções server-side para 10/100/1.000/10.000 clientes.
- `backend/wiaos/model-registry.ts` e `model-router.ts` definem capacidades sem tarifa hardcoded; custos consultam apenas rate cards versionados do Financeiro. MiMo não tem endpoint direto configurado; usar ID explícito da família Xiaomi no OpenRouter.
- `tests/fixtures/wia-model-benchmark.json` oferece sete casos sem PII. `npm run benchmark:wia` é opt-in, usa as chaves configuradas, pode gerar cobrança e imprime resultados brutos sem nota agregada.
- `supabase/migrations/202609260001_internal_finance_pok.sql` adiciona assumptions versionadas e lançamentos financeiros com RLS ligada e sem grant para `anon`/`authenticated`; migration ainda não aplicada/verificada no Supabase remoto.
- `backend/core-app.ts` serve MRR/ARR/ARPA observados de pagamentos confirmados, COGS e fluxo de caixa; os registros sintéticos `checkout:*` estão excluídos enquanto não houver vínculo seguro para evitar duplicação, portanto o primeiro pagamento recorrente pode ficar subcontado. Rotas autorizam somente perfil fundador em cada chamada.
- `src/components/internal/FinanceDashboard.tsx` oferece dashboard, simulador, editor de premissas e registro de custos/caixa; o menu depende de `is_founder` mas a autorização efetiva permanece server-side.
- Rate cards e câmbio ficam em premissas versionadas (`orkto_finance_assumptions`); o dashboard calcula custo estimado mensal por provider/modelo/workspace a partir de `orkto_model_usage`. Tarifas começam vazias, exigem configuração interna e não são tratadas como fatura nem somadas ao COGS conciliado. Lançamentos de custos/canais podem ser agrupados pelo workspace informado.
- Custos de canais, infraestrutura e processador ainda precisam de faturas/importação autorizada. Custo real de IA também depende da tarifa contratada correta e conciliação com a conta do provider.
- O dashboard nomeia “POK Econômico · proxy” (MRR observado − COGS técnico) e “POK Caixa · estimado” (abertura + entradas pagas − saídas pagas). Bases atual e normalizada são separadas; folha/impostos e canais não entram no COGS técnico, embora folha/impostos pagos sigam no caixa. São fórmulas gerenciais provisórias, não definição aprovada de POK nem lucro contábil.
- Preços e mix seed são hipótese; cobrança pública não foi modificada. A sigla POK e critérios finais dos dois relatórios permanecem sem definição encontrada.

## Atualização Full Operational — working tree de 26/09/2026

Esta atualização descreve alterações locais ainda não publicadas. Não é confirmação de migration aplicada, integração ativa ou deployment.

- A WIA agora guarda mensagens de chat por `session_id` e as recupera do servidor; o browser não envia o histórico como fonte de verdade. A interface bloqueia envio se não conseguir recuperar o histórico, para não aparentar persistência quando ela falha.
- O backend tem rotas persistentes para workspace/membership, negócios, triagem, risco, sinais/Mood Ring, cobrança, memória, graph, relatórios versionados, Wrapped, cases, imports/rollback, duplicidade, recompra, recuperação de proposta, orçamento vivo, equipe/convites, plano/uso, notificações e exportação contábil genérica. Estas rotas dependem da migration `20260926192349_orkto_full_operational_v01.sql`, que permanece **não aplicada**.
- UI conectada nesta continuação: quadro de negócios com mudança de etapa auditada e avaliação de risco; Central de Cobrança com registro interno, transições, meta e configuração; Relatórios calculados; Mapa Comercial com relações persistidas e navegação aos módulos; detalhe de cliente com Mood Ring, sinais operacionais e avaliação de risco; importação CSV de clientes com mapeamento, prévia, duplicidades existentes e dentro do arquivo, erros, confirmação, atualização da lista e compensação segura; Sussurro privado no Inbox com histórico, expiração, leitura/não leitura e aviso explícito de que nada será enviado ao cliente. Repetição da confirmação de importação após timeout responde idempotentemente quando o job já foi concluído.
- Conversa WIA continua usando Gemini como provider ativo; DeepSeek, OpenRouter e MiMo permanecem opt-in. Nenhum fallback pago foi ativado.
- Canais externos seguem sem entrega: cobrança e recuperação apenas preparam ações para aprovação; WhatsApp outbound não está configurado. Integração contábil permanece `CONFIGURATION_REQUIRED`; publicação de cases fica fechada pelo gate jurídico.
- O acesso legado a clientes, propostas e conversas ainda é owner-scoped em várias consultas. Não equivale a colaboração multiusuário completa; workspace e membership novos não migraram todos os dados/tabelas antigas.

## Estado de validação

Em 26/09, `npm run lint` (`tsc --noEmit`) passou; 56/56 testes foram executados por compilação temporária. Em 27/09, `npm run test:all` passou **59/59** usando `scripts/run-tests-isolated.mjs`, que compila os testes num diretório temporário e executa `node --test`, contornando a falha de bootstrap do `tsx`. `npm run lint` passou novamente. `npm run dev` foi reproduzido e falha em Node 22.23.2 antes de iniciar, com `SystemError [ERR_SYSTEM_ERROR]`, `syscall: uv_os_get_passwd`, `code: ENOMEM`, vindo de `node:os.userInfo()` chamado por `tsx/dist/temporary-directory...`. Um servidor Vite isolado com `configFile:false` permitiu smoke E2E anônimo da landing/login e do campo de e-mail obrigatório; não houve autenticação, chamada de provider nem teste de persistência pelo browser. O wrapper Playwright não pôde rodar: depende de Bash/WSL, que solicita atualização; `@playwright/cli` não está no cache npm offline. Em 27/09, o build de frontend passou por chamada programática do Vite com `configFile:false` e saída temporária; o CLI/config padrão falhou ao carregar `vite.config.ts` pelo mesmo bloqueio de acesso ancestral do esbuild. O output temporário foi removido após validação e `dist/` não foi tocado. O bundle do servidor foi tentado em caminho temporário, mas esbuild falhou antes da saída com `Cannot read directory "../../..": Access is denied`; classificado como limitação do ambiente, não erro do código.

## Convergência — evidências locais de 27/09/2026

- Um PostgreSQL 17.10 temporário, ligado a `127.0.0.1:48365`, executou as migrations locais com fixtures legadas em ordem de dependência. Verificações finais no scratch: `tables_without_rls=0`, `invalid_constraints=0`, duas memberships de owner criadas, dois clientes e dois orçamentos legados preservados. A prova A/B confirmou que RLS dos novos negócios só expõe linhas do workspace autorizado.
- O frontend foi compilado com sucesso para um diretório temporário isolado; não sobrescreveu `dist/`. O bundle principal excede 1 MB minificado e o Vite emitiu aviso de chunk acima de 500 kB; permanece uma oportunidade de otimização, não uma falha de build.
- A execução não equivale a `supabase db reset`: a ordem lexical falha porque `20260908_launch_hardening.sql` referencia `payment_records` antes de `20260908_quote_retention.sql`; foi necessário reordenar manualmente o grupo. `pg_cron` não estava instalado localmente e seu agendamento foi validado com shim, não com a extensão real. Não existe rollback automático; reversão exige migration compensatória.
- A listagem remota (read-only) mostra histórico Supabase de versões 14 dígitos que não coincide com os prefixos locais de 8 dígitos. O banco remoto contém as tabelas legadas e não recebeu migration. Não executar `db push` até reconciliação de histórico/definições: os arquivos locais seriam considerados versões distintas e podem reaplicar DDL legado.
- Acesso HTTP a workspace foi testado: header arbitrário sem membership dá 403; `member` não altera settings; `admin` e `owner` conseguem e geram evento de auditoria. Ainda não transforma módulos owner-scoped em workspace-shared: `clients`, `quotes`, `proposals` e `orkto_conversations` seguem sem `workspace_id`, e a autenticação central não deriva membership para toda a API legada.
- O teste HTTP A/B do pipeline confirma que um membro lista somente o negócio do workspace autorizado e não altera o registro do workspace B (404, dado de B preservado).
- Corrigido o boot sem `RESEND_API_KEY`: SDK de e-mail passa a ser opcional, com resposta `503` antes de persistência/envio quando não configurado.
- Inventário dos 12 pacotes prioritários permanece **0 DONE / 12 PARTIAL / 0 BLOCKED**. O que foi eliminado nesta rodada foram subgaps de execução de testes, boot sem Resend e testes de ACL acima — não a incompletude de nenhum módulo comercial inteiro. Nenhum commit, push, deploy ou migration remota foi feito.
- Histórico remoto lido (sem escrita): 20260905220031, 20260906145611, 20260908094252, 20260908094655, 20260908184808, 20260908184908, 20260923225648. Versões locais: 20260822, 20260905, 20260906, 20260908 (três arquivos diferentes), 20260918, 202609250001, 202609260001 e 20260926192349. As versões não correspondem e as três migrations 20260908 não têm identificadores únicos entre si; existem versões remotas sem equivalente local. Um db push não foi executado nem simulado contra o projeto remoto, então o efeito statement-a-statement exige reconciliação do histórico e comparação do schema antes de qualquer aplicação.

## Convergência 2 — evidência local de 27/09/2026 (substitui o status técnico acima)

- A cadeia ativa foi reconciliada para 12 arquivos SQL com timestamp único de 14 dígitos. Replay cronológico do schema legado/fixture até o estado atual passou em PostgreSQL 17.10 descartável, sem ordenação manual: legacy schema → migrations em timestamp. A fixture preservou 2 clientes e 2 quotes; a assertion terminou com zero tabelas públicas relevantes sem RLS e zero constraints inválidas, membership/backfill e testes SQL A/B aprovados.
- Ordem ativa exata: `20260905220031_initial_secure_orkto_schema.sql` → `20260906145611_harden_billing_and_profiles.sql` → `20260908094252_quote_retention.sql` → `20260908094655_quote_retention_cleanup.sql` → `20260908184808_launch_hardening_verified_empty_legacy_columns.sql` → `20260908184908_launch_hardening_followup.sql` → `20260923225648_create_tony_persistent_memory.sql` → `20260924000000_orkto_conversations_and_messages.sql` → `20260925000100_wiaos_model_usage.sql` → `20260926000100_internal_finance_pok.sql` → `20260926192349_orkto_full_operational_v01.sql` → `20260927120000_workspace_legacy_ownership.sql`.
- `pg_cron` não integra o caminho core. Instalação opcional fica em `supabase/scheduler/install_quote_retention.sql`; ausência da extensão é `CONFIGURATION_REQUIRED`, não falha da migration. A reversão está documentada em `supabase/reconciled-legacy/ROLLBACK_STRATEGY.md`: sem DOWN destrutiva, com snapshot/restore antes da aplicação e correção forward-only para dados já escritos.
- A autenticação deriva workspace da sessão autenticada + membership ativa; seleção explícita exige membership, e o tenant enviado no body é rejeitado pelos schemas comerciais. `user_id` legado permanece como compatibilidade com o proprietário; writes novos também gravam `workspace_id`. A migration adiciona FKs compostas/trigger de negócio e policies de workspace sem remover colunas antigas.
- Cobertura HTTP com servidor local e fake DB: membership/roles, workspace settings, isolamento de negócios, rejeição de responsável não membro, `workspace_id` falsificado no body ignorado/rejeitado, Clientes CRUD/search/archive, Catálogo read/write/search/archive e preview/commit CSV (commit cruzado retorna 404). Cobertura PostgreSQL real local: RLS A/B para clientes, serviços, quotes, propostas, conversas e mensagens; update/delete/insert entre tenants não afetam B; FKs compostas impedem proposta/conversa/cliente de outro workspace.
- Status dos 12 pacotes: **4 DONE / 8 PARTIAL / 0 BLOCKED**, contra **0 / 12 / 0** antes. DONE local: migrations; workspace/memberships/RLS; Clientes; Catálogo (serviços). PARTIAL: tenant A/B (falta cobertura API de propostas e Inbox), Negócios (sem ciclo completo de histórico/archive), Propostas (sem teste HTTP A/B abrangente), Inbox, WIA/WiaOS, Planos/Billing, Financeiro/POK e dependências avançadas. Clientes e Catálogo têm testes HTTP com persistência simulada e RLS validado separadamente em PostgreSQL descartável; não há alegação de integração com banco remoto.
- Typecheck passou (`npm run lint`); `npm run test:all` passou **63/63**. Build frontend isolado pelo Vite programático transformou 3.153 módulos e concluiu, mas a tentativa de bundle do servidor falhou por restrição de acesso do esbuild ao diretório `../../..`; o comando padrão também falha ao carregar `vite.config.ts` pela mesma restrição. `dist/` foi somente inspecionado, não sobrescrito. Nenhuma migration remota, commit, push ou deploy foi feito.
- Ainda não há reprodução statement-a-statement contra o remoto nem validação em browser autenticado; para aplicação remota faltam reconciliação final com o histórico/schema real, snapshot restaurável e staging. O registro remoto anterior permanece somente leitura.

## Documentos legados relacionados

`docs/ORKTO-MASTER-HANDOFF-V2.md`, `docs/PLANO-PREPARACAO-FUNCIONALIDADES-APROVADAS.md`, `docs/ARCHITECTURE_ONDA0.md` e `docs/CONTRATOS_ENTRADA_SAIDA.md` preservam material anterior. Consultar diferenças antes de seguir instruções de Hermes/Swarm, cores, stack, estados de feature ou endpoints mock; revisar seus rótulos de validade em atualização posterior.

## Convergência 3 — resultado local de 27/09/2026 (status atual)

Esta seção supersede os inventários e resultados de Convergência 2 acima. Não representa aplicação no Supabase remoto, chamada faturável a Gemini ou deploy.

| Pacote | Antes | Depois | Evidência local |
| --- | --- | --- | --- |
| Migrations | DONE local | DONE local | 14 migrations em ordem única replayadas do schema legado no PostgreSQL 17.10 descartável; assertions de constraints, grants, RLS, backfill, memberships, tenant A/B e ACL de Sussurros passaram. |
| Workspace / memberships / roles / RLS | DONE local | DONE local | Autenticação seleciona workspace por membership ativa; owner/admin/member e rejeição de tenant sem acesso cobertos; RLS permite membro do mesmo workspace e mantém isolamento entre workspaces. |
| Clientes | DONE local | DONE local | API HTTP create/read/update/archive/search, import CSV e isolamento testados; SQL/RLS validado na cadeia local. |
| Catálogo | DONE local | DONE local | HTTP A/B CRUD/search/archive e RLS local; preço da proposta vem do item pertencente ao workspace. |
| Tenant A/B | PARTIAL | DONE local | Testes HTTP exercitam Clientes, Catálogo, Negócios, Propostas, Inbox/mensagens, aprovações e ações WIA; tenant arbitrário e relações cruzadas são rejeitados. PostgreSQL valida policies/FKs/RLS separadamente. HTTP usa adapter local que emula Auth/PostgREST, não um Supabase integrado. |
| Negócios | PARTIAL | DONE local | Create/list/detail/update/archive, transição e histórico de estágio, responsável ativo, relações, auditoria, refresh equivalente e negação A/B testados. |
| Propostas | PARTIAL | DONE local | Cliente/negócio/item de catálogo validados no workspace; preço enviado pelo cliente é substituído pelo catálogo; edição, versões, preview público, arquivamento e auditoria cobertos; B não lê, altera, gera versão nem arquiva. |
| Inbox / conversas | PARTIAL | DONE local (fluxo interno) | Webhook de entrada assinado em teste cria conversa/mensagem ligadas a cliente e negócio; membro do workspace acessa; não lida/lida, status, aprovação e trilha auditável persistem no adapter; Sussurro tem destinatário, expiração, ACL sender/recipient/equipe, leitura única e RLS. Envio externo segue `CONFIGURATION_REQUIRED`. |
| WIA / WiaOS | PARTIAL | DONE local (integração controlada) | WiaRun inicia antes da consulta, guarda contexto referenciado, ator/workspace, provider/model/task, tokens/latência; tool determinística T0, ação preparada, aprovação idempotente, tarefa interna e auditoria testadas; falha 429 fica registrada como run `failed`; usuário sem membership recebe 403 sem workspace/run implícito. Gemini permanece principal. Provider e PostgREST foram simulados no teste HTTP; não houve chamada Gemini real nem escrita em Supabase integrado. |
| Planos / Billing | PARTIAL | PARTIAL | Fora desta convergência; os pontos pendentes anteriores permanecem. |
| Financeiro / POK | PARTIAL | PARTIAL | Fora desta convergência; os pontos pendentes anteriores permanecem. |
| Dependências avançadas | PARTIAL | PARTIAL | Nenhuma expansão nesta rodada; status anterior permanece. |

**Contagem:** antes **4 DONE / 8 PARTIAL / 0 BLOCKED**; depois **9 DONE local / 3 PARTIAL / 0 BLOCKED**. Cinco pacotes passaram de PARTIAL para DONE local: tenant A/B, Negócios, Propostas, Inbox interno e WIA/WiaOS controlado. Os quatro DONE anteriores foram preservados. Planos/Billing, Financeiro/POK e dependências avançadas permanecem parciais.

**Migrações e validação:** a cadeia agora contém 14 identificadores únicos em ordem de timestamp, incluindo `20260927150000_core_commercial_relations.sql` e `20260927160000_sussurro_recipient_acl.sql`. O replay real do PostgreSQL 17.10 descartável terminou com `PASS: 14 migrations replayed in timestamp order`; não depende de `pg_cron`. `npm run test:all`: 67/67; `npm run lint` (`tsc --noEmit`): passou. O build completo (Vite, renderização de URLs e esbuild do servidor) passou em diretório temporário `C:\Users\sobooa7iqytvqheo\AppData\Local\Temp\orkto-convergence3-build-b7bd163804cc4f32b6e8aecd189126a8`; `dist/` do checkout foi inspecionado e permaneceu intocado. Vite ainda alerta que o chunk Auth passa de 500 kB minificado.

**Limites externos e de validação:** Gemini foi exercitado por resposta local simulada, não por requisição real para evitar chamada/custo externo; o adapter e o erro de provider foram verificados. WhatsApp outbound não está conectado e retorna `CONFIGURATION_REQUIRED`, sem declarar envio. O HTTP vertical usa servidor Express real e persistência PostgREST em memória; complementa, mas não substitui uma integração autenticada browser→Supabase real. Browser E2E autenticado não foi executado nesta rodada. Nenhuma migration remota, alteração de secrets, commit, push ou deploy foi feito.

## Convergência 4 — fechamento local de Planos/POK e Inbox externo

Esta seção supersede a contagem da Convergência 3. Não representa produção pronta, migration remota, cobrança, envio de mensagem ou chamada real ao Gemini.

| Pacote | Antes | Depois | Evidência local |
| --- | --- | --- | --- |
| Migrations | DONE local | DONE local | 15 migrations reproduzidas em PostgreSQL 17.10 descartável, em ordem de timestamp, partindo de schema/fixtures legadas; assertions de RLS, grants, constraints, backfills, memberships e tenant A/B passaram. |
| Workspace/RLS | DONE local | DONE local | Mesmo baseline anteriormente validado; nenhuma mudança de schema nesta rodada. |
| Clientes | DONE local | DONE local | Mesmo baseline anteriormente validado. |
| Catálogo | DONE local | DONE local | Mesmo baseline anteriormente validado. |
| Tenant A/B | DONE local | DONE local | Suite HTTP de integração e assertions Postgres locais preservadas. |
| Negócios | DONE local | DONE local | Ciclo e isolamento HTTP continuam cobertos. |
| Propostas | DONE local | DONE local | Relações e tenant A/B cobertos; limites por plano checados no servidor. |
| Inbox interno | DONE local | DONE local | Conversas, mensagens, aprovação e auditoria continuam persistentes no teste de integração. |
| WIA/WiaOS | DONE local controlado | DONE local controlado | Gemini continua principal. Sem `GEMINI_API_KEY` no ambiente verificado; nenhuma chamada externa foi feita. Resposta controlada/testes de adapter não equivalem a chamada real. |
| Planos/Billing | PARTIAL | DONE local (engine/configuração) | Catálogo versionado com Starter, Pro, Business, Scale, Enterprise, Founders e Legacy Standard; trial/expiração/read-only, feature entitlement, usage, limites server-side, API de catálogo sem preço público e checkout/cobrança desativados; testes unitários + HTTP cobrem seats, WIA, propostas e bypass. Valores numéricos de seats e WIA seguem `null`/sem teto até configuração comercial aprovada; a regra é configurável e o teste verifica limites quando definidos. |
| Financeiro/POK | PARTIAL | DONE local (modelo/dashboard) | Premissas versionadas, POK Caixa/Econômico, MRR/ARR/ARPA observados, COGS técnico, AI/canal/infra/processador separados, custo real versus normalizado, cenários POK/Base/Favorável em 10/100/1.000/10.000, meta 15%, hard cap 20%, alerta de caixa negativo e origem dos custos. Sem fonte, CAC/LTV/churn/NRR ficam “sem dados”; canal e custos provider precisam de eventos/faturas reais para valores observados. As fórmulas POK continuam proxies gerenciais. |
| Dependências avançadas | PARTIAL | PARTIAL | Permanece o único pacote PARTIAL agregado, conforme escopo desta convergência. |

**Contagem local:** antes **9 DONE / 3 PARTIAL / 0 BLOCKED**; depois **11 DONE / 1 PARTIAL / 0 BLOCKED**. Os dois pacotes que passaram de PARTIAL para DONE local foram Planos/Billing e Financeiro/POK. “DONE local” significa código/schema/testes preparados no checkout; não significa que as migrations estejam no projeto remoto nem que preços/cotas comerciais tenham sido aprovados.

**Inbox externo:** `backend/channels/channel-adapter.ts` define o contrato comum para send, idempotency lookup, confirmação normalizada, id externo, falha, backoff/reconciliação e auditoria. `/api/conversations/:id/send` sem adapter emite evento auditável e retorna `CONFIGURATION_REQUIRED`; não persiste mensagem outgoing nem declara entrega. Repetições ambíguas exigem reconciliação por idempotency key antes de retry. Não há adapter WhatsApp/Instagram conectado e o retry é um plano para o chamador/scheduler persistir, não execução sem credencial.

**Validação 27/09:** `npm run test:all` **84/84**; `npm run lint` (`tsc --noEmit`) passou. PostgreSQL local: **15/15** migrations aplicadas e assertions passaram. Build Vite e esbuild server concluíram em diretório temporário separado; o build Vite avisou que os chunks Auth (916 KB) e entry principal (1.025 MB) excedem 500 KB. `dist/` conservou os mesmos 41 arquivos, 3.285.750 bytes e hash de snapshot antes/depois; temporários foram removidos. A execução inicial de esbuild sem permissão falhou por acesso à árvore ancestral do Windows; repetição isolada aprovada passou.

**E2E real bloqueado:** `npm run dev` termina antes de abrir porta em Node 22.23.2 com `SystemError [ERR_SYSTEM_ERROR]`, `uv_os_get_passwd returned ENOMEM`, em `node:os.userInfo()` chamado por `tsx/dist/temporary-directory...`. O projeto Supabase real continua apenas com o schema antigo de sete migrations, e a chamada real ao Gemini requer credencial ausente. Os testes HTTP locais usam Express real mas Auth/PostgREST em memória; não substituem navegador autenticado conectado a Supabase. Para terminar fora deste ambiente: iniciar o app num host Node/Windows saudável sem a falha `uv_os_get_passwd`, aplicar primeiro em staging com schema/dados sanitizados e testar o fluxo autenticado browser→Supabase; configurar chave Gemini de teste server-side sem expô-la e executar uma única consulta barata. Não declarar produção pronta antes disso.

**Supabase remoto:** histórico remoto é exatamente o prefixo das 7 primeiras versões locais; as 8 versões de 24–27/09 estão ausentes. O relatório [`SUPABASE_REMOTE_MIGRATION_READINESS.md`](SUPABASE_REMOTE_MIGRATION_READINESS.md) registra tabelas/colunas/policies observadas, delta, riscos, backfills e plano de staging. Sem dump completo de funções/triggers/grants/storage e teste de staging, continua **NOT SAFE TO APPLY**. Nenhuma alteração remota, secret, commit, push, deploy ou cobrança foi feita.

## Convergência 6 — estado avançado atual

O inventário atual das 21 capacidades avançadas é **15 DONE local / 0 PARTIAL / 4 BLOCKED_EXTERNAL / 2 BLOCKED_LEGAL** (`COMPLETE_LOCAL_WITH_EXTERNAL_AND_LEGAL_BLOCKERS`). Isso não é production-ready. A suíte local reportou 106/106 testes, typecheck passou e o frontend foi compilado em pasta temporária sem mudar `dist/`. O PostgreSQL descartável não iniciou por restrição do `initdb` no sandbox Windows; nenhum SQL/migration foi aplicado no remoto. Ver [`ORKTO_ADVANCED_CONVERGENCE_6_2026-09-27.md`](ORKTO_ADVANCED_CONVERGENCE_6_2026-09-27.md) para capacidades, testes e bloqueios detalhados.

## Production Readiness — replay externo tentado em 27/09/2026

O runner foi executado novamente para as **16/16 migrations** e reconheceu as quatro assertions/fixtures esperadas. O resultado foi `BLOCKED_ENVIRONMENT` em `POSTGRES_PREFLIGHT`: `initdb.exe`, `pg_ctl.exe`, `psql.exe` e `postgres.exe` não estão no PATH nem em `C:\Program Files\PostgreSQL`; Docker/Podman e WSL não estão disponíveis. Nenhum cluster foi criado, `initdb` não foi chamado e **0 SQL/migrations** foram executados. O relatório e log completos ficam em [`evidence/migration-replays/migration-replay-20260928T004020664Z-24525e54`](evidence/migration-replays/migration-replay-20260928T004020664Z-24525e54). O script agora informa `NOT_EVALUATED_LOCAL_ONLY` para comparação remota, pois não acessa Supabase.

A leitura remota somente leitura confirma as mesmas **7 versões** conhecidas (`20260905220031` a `20260923225648`) e o projeto ativo usa PostgreSQL `17.6.1.127`. A lista de extensões informa seis instaladas, incluindo `pgcrypto` e `pg_cron`; `ltree` e `btree_gist` aparecem disponíveis, mas não instaladas. O inventário completo de schema local não foi gerado. Portanto `Target schema = NOT_READY`, `Remote reconciliation = BLOCKED` (schema efetivo sem comparação; diferenças permanecem `UNKNOWN`) e `Staging = BLOCKED`, mantendo o plano como draft. O gate `MANUAL_AUTH_CONFIGURATION_REQUIRED` permanece. Nenhuma migration remota, escrita remota, alteração de Auth, secret, deploy, commit ou push ocorreu.

## Correção do servidor Vite local — 27/09/2026

O Tailwind/Vite mantinha no CSS uma referência a `favicon.svg` de um diretório descartável `.tmp-safe-build-*` que já havia sido removido, causando `ENOENT` no protótipo local. `src/index.css` passou a excluir esses diretórios da varredura de fontes Tailwind, e `.gitignore` também os ignora. Verificado no servidor já aberto: `src/index.css`, `/?prototype=hoje`, `/favicon.svg` e `src/main.tsx` retornaram HTTP 200; o CSS entregue não contém `.tmp-safe-build-`. `npm run lint` passou. Isto corrige o erro local de desenvolvimento, não valida deploy nem produção.

## Production Readiness — runners de migration preparados em 28/09/2026

A estratégia de replay foi migrada para CI PostgreSQL 17 como caminho preferido. `.github/workflows/validate-migrations-postgres17.yml` executa fixture → 16 migrations em ordem → assertions → inventory e publica artifact de evidência; o workflow ainda não foi executado. `scripts/validate-migrations.mjs` contém a lógica compartilhada; o wrapper `scripts/validate-migrations-local.ps1` fica como fallback para PostgreSQL 17 local descartável.

Status: CI runner `READY`; replay `AWAITING_EXECUTION`; target inventory `NOT_READY`; exporter catalog-only `READY`; diff read-only (ledger + schema object) `READY`; staging `READY_DRAFT`, ainda `DRAFT_BLOCKED_BY_MIGRATION_REPLAY`. Supabase gerenciado só recebe consultas read-only pelo novo exportador: a fixture é incompatível com schemas `auth`/`storage` preexistentes e o runner recusa target não vazio. Nada foi executado contra PostgreSQL nesta atualização; nenhum recurso remoto foi criado/alterado. Proteção Auth permanece `MANUAL_AUTH_CONFIGURATION_REQUIRED`. Evidência/instruções em [`ORKTO_MIGRATION_VALIDATION_RUNNERS_2026-09-28.md`](ORKTO_MIGRATION_VALIDATION_RUNNERS_2026-09-28.md).

## Atualização posterior — Frente A, 28/09/2026

Esta seção substitui os estados de readiness acima, que permanecem como histórico. O CI [run 36374412432](https://github.com/peixotodavy831-stack/Orktoverdadeiro/actions/runs/36374412432) aplicou **17/17 migrations** em PostgreSQL 17 descartável e **10/10 pendentes** em baseline Supabase-like sanitizado; as assertions de segurança passaram e o inventário do alvo foi exportado. A comparação efetiva com o remoto foi somente leitura: sete versões constam no ledger remoto; dez posteriores estão ausentes. Nenhuma diferença de segurança de objetos ORKTO permaneceu sem explicação no escopo comparado. Isso não comprova equivalência dos schemas gerenciados Supabase nem autoriza promoção à produção.

A auditoria focada de aplicação detectou sete caminhos de autorização/idempotência; seis foram corrigidos localmente, e o PIX público foi bloqueado com erro explícito até existir intent durável e reconciliação de pagamento. As correções não estão no commit de CI e o checkout contém muitas alterações anteriores; não tratar o GitHub como snapshot atualizado da aplicação. Ver [`ORKTO_SECURITY_BASELINE_RESULT_2026-09-28.md`](ORKTO_SECURITY_BASELINE_RESULT_2026-09-28.md) e [`ORKTO_STAGING_EXECUTION_PACKAGE_2026-09-28.md`](ORKTO_STAGING_EXECUTION_PACKAGE_2026-09-28.md).

Status: migration replay `PASS_LOCAL_CI`; target schema `READY_AS_ARTIFACT`; reconciliação ORKTO `EXPLAINED_READ_ONLY`; staging `READY_DRAFT_NOT_EXECUTED`; Auth `MANUAL_AUTH_CONFIGURATION_REQUIRED`. A validação browser→Supabase real, restore em staging, chamada Gemini controlada e canal sandbox continuam sem evidência. Não houve migration remota, deploy, cobrança, mensagem externa ou alteração de secrets.

## Staging Validation v0.1 — snapshot e dependência externa

O código validado foi congelado fora do repositório em snapshot com 169 arquivos, 17 migrations e manifesto SHA-256 por arquivo; o ZIP e os hashes constam em [`ORKTO_STAGING_VALIDATION_2026-09-28.md`](ORKTO_STAGING_VALIDATION_2026-09-28.md). Cinco execuções consecutivas recentes de `test:all` terminaram 109/109; uma execução anterior 108/109 não teve saída detalhada preservada e não foi reproduzida. Build temporário e typecheck passaram. O snapshot permaneceu idêntico à árvore de origem após os testes.

O único projeto Supabase conectado é o projeto existente `qneqljlphgkptebsaonb`, que não pode ser usado para writes de staging. Projeto isolado ainda não foi criado; aguardam confirmação da organização/custo exigida pela plataforma e configuração própria. Nenhuma migration ou configuração de Auth foi alterada remotamente. A meta atual é validar em staging, **não** declarar produção pronta.
# Readiness addendum — 2026-09-28, after frozen v04

The v04 staging snapshot remains immutable and is **not** represented by the dirty checkout. Local work after v04 added a tenant-scoped WIA audit-history read route, structured/redacted logging and request IDs, proposed migration `20260928130000` for durable payment/channel ledgers, plus local webhook/receipt handling and tests. These are local candidate changes only; the staging database remains at 17 migrations. The candidate now has 18 local migrations and requires a fresh PostgreSQL 17 CI replay before staging promotion. The Windows validator stopped at `POSTGRES_PREFLIGHT` (PostgreSQL 17 binaries absent; zero SQL executed). No production, staging migration, external send or charge was performed in this addendum.

Latest local evidence: `npm run test:all` 125/125 PASS, `npm run lint` PASS, and safe `npm run readiness:build` PASS outside the sandbox filesystem restriction with `dist/` hash-preserved. A secret scan found a production **anon/public** JWT in the first isolated temporary frontend bundle (inherited from the checkout `.env`); no deployment occurred. The readiness build now uses a scrubbed staging-shaped test environment and an empty env directory, checks frontend assets for production refs, and renders a staging-invalid public URL. The repeated bundle scan covered 46 files with zero findings. This synthetic build is **not** a deployable staging artifact. A coherent snapshot still needs real staging publishable config and environment-boundary verification before Preview. The channel delivery ledger is not yet connected to a real provider or Inbox read state, and PIX remains disabled pending staging/provider reconciliation evidence.

PostgreSQL 17 CI replay for the isolated migration candidate subsequently passed in [run 36492322327](https://github.com/peixotodavy831-stack/Orktoverdadeiro/actions/runs/36492322327) at commit `8e2bb78`: legacy fixture + **18/18 migrations** + assertions, and Supabase-like baseline + **11 pending migrations** + security assertions. Both evidence artifacts were uploaded. Earlier failed runs revealed an omitted legacy `SECURITY DEFINER` allowlist entry and then a syntax error in that new assertion; both were corrected before this passing run. This proves the proposed migration's local/CI replay, not its application to staging or production. Staging still has 17 migrations, and the Preview/Auth A-B/browser gates remain unverified.

A targeted staging-boundary review found that a Preview bound to the known staging Vercel project could skip validation when both `APP_ENV` and `VITE_APP_ENV` were absent. The guard now recognizes the fixed staging project ID and fails closed unless both flags and the pinned project match. A regression test, 125/125 local tests, typecheck, isolated frontend/server build and runtime smoke passed after the change. This guard change is local-only; it does not prove the actual Vercel Preview environment is configured correctly.

The PIX path now has a local server-only orchestration module using migration 18's durable claim/fencing RPCs. Fake-adapter tests cover replay, conflicting payload, concurrent same-key calls, provider timeout/reconciliation and a lost claim. The public PIX route remains 503: no Asaas-specific safe-create/reconciliation adapter or sandbox evidence exists, and no charge was attempted. After this addition, `npm run test:all` passed **131/131**, `npm run lint` passed, and isolated frontend/server build plus smoke passed with `dist/` preserved. This is **not** PIX production activation.

## 2026-09-28 — current convergence source of truth

- `TARGET_LOCAL_CI = 18` migrations; `STAGING_CURRENT = 17`; production was not contacted in this turn and must remain unchanged. Older migration counts in this file are historical records, not current target values.
- Migration 18 is `20260928130000_durable_payment_and_delivery_ledgers.sql`. Current local candidate adds `proposals.slug VARCHAR(64)` so new public tokens can contain 48 lowercase hex characters (192 random bits). Its SQL checksum must be taken from the final v10 manifest. The prior CI run passed an earlier version of this file; final SQL requires a fresh replay.
- The read-only gate reports `STAGING_SCHEMA_OUTDATED` for 18/17 and performs no remote write. Migration 18 is prepared but not authorized/applied; see [`MIGRATION_18_STAGING_EXECUTION.md`](MIGRATION_18_STAGING_EXECUTION.md).
- Public proposal links now preserve existing 8-character links only until expiry, generate 24-byte new tokens, return a minimal projection without internal IDs or customer contacts, set `Cache-Control: no-store`, and avoid token-bearing paths in error logs. Local regression evidence must be rerun after the patch.
- New security route matrix and manual review notes are [`ORKTO_API_AUTHORIZATION_MATRIX.md`](ORKTO_API_AUTHORIZATION_MATRIX.md) and [`ORKTO_SECURITY_AUDIT_2026-09-28.md`](ORKTO_SECURITY_AUDIT_2026-09-28.md). The latter explicitly does not claim a completed formal scanner or live RLS audit.
## Current gate checkpoint — 2026-10-06

The current PASS/PENDING/BLOCKED/NOT RUN table is maintained in [`../ORKTO_CURRENT_STATE.md`](../ORKTO_CURRENT_STATE.md). This file preserves earlier dated engineering evidence; old migration counts and Preview/E2E statements above are historical. Current staging ledger is 27/27, the staging Preview and covered Auth A/B browser path passed, and production was not touched. Core mutation conversion, final security review, post-change full local CI and snapshot remain open. `READY_FOR_PRODUCTION_CANDIDATE=NO`.
