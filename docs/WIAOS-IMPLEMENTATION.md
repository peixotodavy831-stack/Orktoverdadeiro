# WIA / WiaOS — contrato vigente (14/11/2026)

## Negociação por conversa e bloqueio da hospedagem — 14/11, 12h48 BRT

O novo fluxo de negociação está implementado e testado, mas a Vercel recusou a publicação: a equipe Hobby atingiu o limite fluidCpuDuration (FAIR_USE_LIMITS_EXCEEDED). A versão anterior também retorna 402 DEPLOYMENT_DISABLED. A API da equipe informa liberação em 14/12/2026 às 12:12:58 BRT; não foi alterado plano ou cobrança. Este estado substitui as verificações 200 históricas abaixo.

Somente a migração 20261114151736 foi aplicada no staging, com 55 entradas anteriores preservadas. Readback: 56 migrações, função com corpo igual ao testado e execução negada a anon/authenticated. Edge v45 ACTIVE com JWT; novo fluxo explicitamente WIA_SALES_ENABLED=OFF até publicar a interface correspondente. Nenhum cliente/negócio foi criado na validação hospedada, nenhum novo consumo Gemini, produção não alterada. Contrato, testes e retomada: docs/05_ENGINEERING/WIA_VENDAS_POR_CONVERSA.md e r5/WIA_SALES_RESULT_2026-11-14.json.

## Chat contínuo publicado em staging — 14/11/2026

O endereço fixo https://orkto-staging-wia-peixoto.vercel.app/ agora aponta para dpl_DVzRdnXqX7t4szLEmUHNHfWTgquq (Preview READY). Edge orkto-core-mutations v43 ACTIVE com JWT no projeto ghrjongiodziasupakrk. Raiz e readiness 200; API WIA sem sessão retorna 401. Produção não alterada.

A WIA apresenta conversa contínua, histórico, nova conversa, respostas copiáveis e fontes recolhidas. Mantidos identidade visual e compositor original. A conciliação usa serviceRunId, correspondente ao run_id persistido, para evitar respostas duplicadas após readback. Erros preservam a pergunta; digitar a próxima mensagem durante o processamento não apaga o novo rascunho.

Respostas answer/ask_clarification comuns não exigem aprovação artificial. Propostas e ações continuam sujeitas à revisão e às permissões existentes; o modelo não recebe capacidade de enviar mensagens externas. Alegações de execução sem confirmação são bloqueadas. Gemini tem limite de saída 2048 tokens e erro explícito MODEL_OUTPUT_LIMIT, sem retry automático.

Validação: 460 testes principais passaram antes da última correção de conciliação; regressão final 42/42, ferramentas 110/110, typechecks e build passaram. Seis cenários locais de navegador passaram em desktop/celular, claro/escuro, incluindo histórico, reload, falha e digitação concorrente. Fixtures não são E2E hospedado. A nova interface autenticada hospedada permanece NOT_VERIFIED: navegador minimizado, automação nativa sem resposta e Browser Use sem navegador disponível. O sucesso Gemini real anterior permanece registrado, sem nova geração durante esta publicação. Detalhes em r5/WIA_CHAT_UI_RESULT_2026-11-14.json. READY_FOR_PRODUCTION_CANDIDATE permanece NO.

## Fonte de verdade e responsabilidade

O banco é a fonte do estado operacional. A WIA propõe respostas e decisões; a WiaOS fornece roteamento, ferramentas, contexto e guardrails. O gateway Edge autentica, verifica membership/papel/plano e executa ferramentas. O navegador recebe resultados, não atesta sua origem. As funções SQL privilegiadas são reservadas a service_role, usam search_path vazio e revalidam autorização.

Fluxo principal: WiaWorkspace → POST /api/wia/route-agent → CoreMutationClient → orkto-core-mutations / PREPARE_WIA_REQUEST → prepareTrustedRequest → ferramentas T0 ou Gemini → orkto_wia_finish_request.

## Fluxos e estados

- PREPARE_WIA_REQUEST: ativo em todas as variantes de ambiente da rota principal. Payload contém mensagem e sessão opcional; provedor, uso, tools e conclusão são calculados no servidor.
- PREPARE_WIA_T0: contrato de compatibilidade somente leitura. Compartilha o ciclo com fingerprint e resposta persistida; não permite preparação com efeitos.
- START_WIA_RUN / COMPLETE_WIA_RUN: rejeitados como comandos públicos pelo Edge. As funções SQL equivalentes permanecem auxiliares internas service-only. A rota principal não os envia.
- /api/wia/decide: endpoint de compatibilidade que delega ao mesmo PREPARE_WIA_REQUEST. Preserva referências de contexto verificadas no servidor e rejeita histórico/fatos de execução enviados pelo navegador. Não grava quota, run, usage ou auditoria diretamente.
- /api/reports/:reportId/interpret: usa PREPARE_WIA_REPORT, dentro do mesmo runtime. Métricas são carregadas pelo servidor; versão, interpretação, run, auditoria e Pulso são confirmados na mesma transação. Dados calculados são imutáveis; correções geram uma nova versão de relatório.

Run running significa operação reivindicada; succeeded significa preparação persistida, não envio externo. failed registra falha. A ação preparada tem seu próprio estado awaiting_approval/prepared/rejected/executed. Aprovação interna não comprova entrega externa.

## Idempotência, auditoria e recuperação

PREPARE exige x-idempotency-key estável. O trace deriva de workspace, ator e chave. A reivindicação compara fingerprint do payload e mantém um único run. Admissão concorrente é serializada por ator/workspace em advisory lock transacional. Replays não gastam novamente o orçamento de admissão.

A migração 20261113143102_wia_atomic_completion.sql faz a conclusão de run, usage, tool calls, ação, eventos, auditoria, replay e liquidação Pulso numa única transação. Uma conclusão repetida com conteúdo diferente falha. Qualquer falha de auditoria ou ledger reverte tudo; o servidor não retorna sucesso nem repete inferência automaticamente.

A RPC service-only orkto_wia_reconcile_requests recupera até 50 runs running com mais de 10 minutos, por workspace. A Edge a chama antes de nova preparação autorizada. A recuperação grava failed/execution_abandoned, mantém consumo desconhecido como unknown e não reembolsa nem chama provedor. É recuperação sob demanda; não existe agendamento novo. A persistência da recuperação e sua auditoria também são atômicas.

Mensagens de chat têm gravação e leitura de confirmação. Uma falha após a conclusão retorna CHAT_PERSISTENCE_UNAVAILABLE; repetição da mesma operação recupera a resposta persistida sem nova inferência.

## Provedores, consumo e memória

O Model Registry fast/standard/deep e as ferramentas existentes foram preservados. No caminho Edge atual, Gemini ainda depende do gate explícito de staging/workspace, secret, tarifa efetiva e franquia Pulso aprovada. Não há fallback pago ou simulado em staging/produção. Tokens vêm do provedor e são validados; custo estimado não é gasto de caixa confirmado. T0 não chama modelo.

Memórias e histórico não substituem o banco. O caderno digital contém lições sintéticas pendentes de revisão; não representa fine-tuning nem aprendizado automático comprovado. Memory Fabric não foi duplicado.

## Evidência e implantação

Migração nova: IMPLEMENTED, TESTED em PostgreSQL 17.12 descartável local com 55 migrações e asserções de RLS/grants, ator indevido, fingerprint divergente, rollback de auditoria, repetição e recuperação. Aplicada somente no staging em 13/11/2026; SHA e publicação registrados em staging-release-verification.json.

Ordem executada no staging: inventário/histórico remoto verificado → somente a nova migração aplicada → Edge v38 publicada com JWT → Preview de backend/frontend publicado. Próxima etapa: testes autenticados de staging. Não promover produção sem evidência e autorização. O baseline local mais recente é 20261029224850; versões de staging não são presumidas equivalentes por contagem.

Staging: CLI oficial autenticada após login do proprietário. Migração 20261113143102 aplicada com histórico anterior preservado; Edge orkto-core-mutations v38 ACTIVE com JWT; corpos SQL e grants comparados, três triggers presentes, zero novos avisos de segurança. Preview inicial https://orkto-staging-cz40bjnyd-peixoto-s-projects1.vercel.app/ READY, raiz e /api/ready retornam 200, Supabase Auth reachable e Google pilot conferido no JavaScript. O primeiro Preview não recebeu a configuração Google da branch; foi substituído por publicação com configuração explícita no build e servidor. E2E autenticado e inferência Gemini NOT_VERIFIED. Após autorização expressa do proprietário, teste, tarifa interna R$ 0 e validade da franquia existente renovados até 14/11/2026 às 19:22:26 BRT; readback remoto confirmou versão 3 e saldo restante de 1.000 milipulsos. O ledger anterior unknown permanece inalterado. POST sem sessão na origem do Preview retornou 401 ORKTO, sem inferência. Produção não foi alterada.

Executar npm run test:all, npm run lint, npm run lint:edge, npm run build, npm run readiness:secret-scan. Para replay real usar scripts/validate-migrations-local.ps1 com PostgreSQL 17 e ExpectedMigrationCount 55; testes SQL adicionais em supabase/tests/assert_wia_request_provenance.sql. Fixtures HTTP/provedores fictícios não são E2E hospedado.

Aprovações WIA e Inbox têm conteúdo imutável e validade padrão de 24 horas; a Inbox recebe prazo quando antes estava sem validade. Relatório calculado e seus metadados são imutáveis; alterações geram nova versão. Alterar conteúdo exige uma nova ação/tarefa. Prazos explícitos anteriores da Inbox são preservados. Aprovar uma ação expirada é recusado; rejeitar uma ação WIA expirada continua permitido. A interface mostra a validade, mas a decisão efetiva é validada no banco. Nenhum limite comercial de créditos ou preço de plano foi modificado.

Validação final: 450 testes principais e 110 auxiliares passaram; replay de 55 migrações PostgreSQL 17.12, contratos de segurança/privacidade/aprovação e corridas em processos psql independentes passaram. Artefato: docs/09_EXECUTION/evidence/real-system-2027/r5/WIA_HARDENING_RESULT.json.

READY_FOR_PRODUCTION_CANDIDATE = NO. Pendências: login Google do proprietário e E2E autenticado com provedor permitido; testes A/B hospedados de isolamento, aprovação e recuperação ainda não foram executados. Publicação em staging não comprova prontidão de produção.

## Ajuste após tentativa real de 13/11 às 19h27

O proprietário conseguiu entrar e consultar a WIA, mas a chamada ao Gemini excedeu o timeout de 15s. Run failed/provider_timeout e reserva unknown confirmados remotamente; os registros foram preservados. Não houve resposta validada do modelo. A Edge v39 publicada usa limite de provedor 40s, gateway 50s e função Vercel 60s, com MODEL_TIMEOUT explícito e sem retry automático. Regressão focada 29/29 e typechecks passaram. Preview corrigido: https://orkto-staging-lr0ybum4f-peixoto-s-projects1.vercel.app/ ; READY e /api/ready 200. Após autorização expressa, foi acrescentado exatamente 1 Pulso (política v4, franquia total 3.000 milipulsos, saldo de teste 1.000), mantendo o vencimento de 14/11 às 19h22 BRT. Reteste real ainda pendente.

## Endereço fixo e diagnóstico sem geração — 13/11, 20h

A segunda tentativa real excedeu 40s (trace 7f554cfc-5003-4276-8399-c74768b4b719); reserva preservada como unknown. Outra tentativa foi bloqueada por limite. O proprietário informou estar no Preview antigo nlwxxb8o0. O inventário do Auth confirmou site_url nesse Preview e ausência dos novos Previews na allowlist, explicando o retorno à versão antiga após Google.

Foi criado o alias exclusivo de staging https://orkto-staging-wia-peixoto.vercel.app/ para dpl_BPwzXr85TzzBYet1k3L34PnvWr2a. APP_URL/PUBLIC_SITE_URL e origem do servidor apontam para o alias. Foram alterados somente auth.site_url e auth.additional_redirect_urls, preservando as 18 URLs anteriores e as demais 24 configurações. Diff de readback sem diferenças; raiz e /api/ready 200; chamada sem sessão na origem fixa retorna 401 ORKTO. Fluxo de login Google real no alias ainda depende do proprietário.

Edge v40 inclui verificação opcional de metadados por GET do modelo: apenas proprietário/admin autenticado, tenant ativo e gate de staging; prazo 6s, sem generateContent, sem reserva ou cobrança de Pulso, sem retorno/log de chave ou corpo do Google. A interface oferece Verificar conexão Gemini em Disponibilidade e integrações. O cliente WIA espera até 55s (provedor 40s, gateway 50s, Vercel 60s); timeout do navegador informa desfecho desconhecido e não vira falso erro de conexão local. Regressão focada 31/31 e typechecks passaram. Saldo real restante: zero, com 3.000 milipulsos unknown preservados. Não foi concedido novo crédito nem feita nova geração. Prontidão do provedor continua NOT_VERIFIED.

## Chat autenticado com Gemini confirmado — 13/11, 20h23 BRT

O proprietário entrou no endereço fixo. O diagnóstico do modelo antigo respondeu em 106ms; no Flash-Lite, GET de metadados e POST countTokens responderam em 155ms, sem geração nem Pulso. Com WIA_GEMINI_MODEL=gemini-3.5-flash-lite, a Edge v41 usa thinkingLevel MINIMAL para esse modelo, preserva LOW no 3.8 e não faz fallback nem retry automático. Mesma chave, gate de staging/workspace, modelos e memória governados, schema/uso/aprovações preservados. Regressão focada 32/32 e edge typecheck passaram.

Após aprovação expressa de 20 Pulsos de teste, política v5 ficou com 23.000 milipulsos totais (3.000 anteriores unknown preservados +20.000 novos), com vencimento original de 14/11 às 19h22 BRT. Tarifa interna R$0 do Flash-Lite registrada com versão1; não é comprovante de cobrança de caixa do Google. Nenhum plano pago ativado.

Foi enviada exatamente uma consulta sintética oi pela interface autenticada. Trace bd475f00-43b7-4ec9-83e7-afd26cc59219: succeeded, Gemini real gemini-3.5-flash-lite, 311 tokens, inferência 851ms e run1263ms. A WIA respondeu Olá! Como posso ajudar você hoje na ORKTO?, identificada como rascunho. Readback remoto confirmou um usage, uma auditoria, um evento de decisão, mensagens user/assistant e conteúdo idêntico à resposta transacionada; ledgerconsumed1000. Saldo restante confirmado:19.000 milipulsos, equivalentes a19 consultas da classe normal configurada. Evidência: docs/09_EXECUTION/evidence/real-system-2027/r5/flash-lite-success-verification.json.

Isso valida uma conversa sintética autenticada no workspace autorizado, não toda a matriz A/B, aprovações, relatórios ou produção. READY_FOR_PRODUCTION_CANDIDATE permanece NO. Produção não alterada.
