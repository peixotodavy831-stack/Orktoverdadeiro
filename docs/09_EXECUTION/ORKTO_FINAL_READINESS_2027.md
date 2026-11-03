# ORKTO — prontidão técnica para2027

Data:03/11/2026. **Relatório em andamento; missão não concluída.** Branch exclusiva `feat/orkto-real-system-2027`. Base desta rodada `2208707`; código local validado `a03b50f9a513e3f7c51fefd2ed662118ea9cccd1`; runtime publicado histórico `389a9c893a87ea18785241e7f6a1a219d964dd53`. Não confundir a engenharia local seguinte com o candidato publicado.

## A. Resumo executivo

A ORKTO possui uma implementação extensa de CRM, WIAOS, Radar, gateway de mutações, integrações oficiais e governança. O ciclo comercial completo com Google A/B, modelo real, canal Meta e Asaas não está homologado. Login manual na tela Hoje foi confirmado pelo proprietário; não foi capturada sessão nem provado o isolamento autenticado completo. Venda pública e produção continuam bloqueadas.

O arquivo da missão chegou inicialmente truncado na seção5; a continuação completa foi recebida diretamente do proprietário. Foram lidos Master, HandoffV2, SOURCE_OF_TRUTH, R4, NEXT, matriz de funcionalidades, WhatsApp E2E e Pilot01. Não foi encontrado AGENTS.md na árvore deste checkout ou nos diretórios-pai verificados. Worktrees e alterações locais anteriores foram inspecionados e preservados.

Verificação de infraestrutura atual: Vercel retornou o mesmo Preview frefbzvte como READY no projeto staging. Supabase recusou list_edge_functions com `MCP -32600: You do not have permission to perform this action`. O proprietário preferiu reconectar depois. Não tentar outro canal para contornar a falta de autorização; o estado remoto de banco/Edge não foi reconfirmado nesta rodada.

## B. Inventário e matriz consolidada

Estados usados: IMPLEMENTED, PASS_LOCAL, PASS_STAGING, PASS_PROVIDER_E2E, BLOCKED_EXTERNAL, FAILED e NOT_TESTED. Prova manual é identificada como evidência do proprietário, sem promoção a E2E. Os PASS_STAGING históricos abaixo têm data e SHA próprios.

| Requisito | Implementação encontrada | Correção desta rodada | Teste | Ambiente | Evidência | Estado | Dependência restante |
|---|---|---|---|---|---|---|---|
| Consulta WIA a propostas sem resposta | Roteador T0/Edge e registry existentes | Intenção explícita, somente enviadas/sem decisão, exclui arquivadas/expiradas | Filtros e fontes de tenants distintos | Local com doubles, a03b50f | tests/wia-operational-read.test.ts; recibo R5 | PASS_LOCAL | Edge/candidato e HTTP autenticado |
| Acompanhamentos e negócios em negociação | Tarefas/negócios persistidos no schema | Consultas compartilhadas, não previsão de venda | Estado, data e isolamento | Local com doubles, a03b50f | Mesmo teste; recibo R5 | PASS_LOCAL | Homologação autenticada com banco real |
| Histórico de negócio | orkto_wia_events e endpoint de histórico | WIA exige ID e verifica empresa antes de eventos | Negativo de ID estrangeiro e fontes | Local com doubles, a03b50f | Mesmo teste; recibo R5 | PASS_LOCAL | Homologação remota |
| Totais operacionais confiáveis | Tools T0 limitadas | Detecta truncamento, exclui arquivados, preserva fontes completas no tool audit | Mais registros que o limite | Local com doubles, a03b50f | tests/t0-tools.test.ts; wia-trusted-edge.test.ts; recibo R5 | PASS_LOCAL | Banco real |
| Chat privado/reload | Gateway, histórico durável e migration54 | Preservados | R2/R4 históricos e teste de replay | Local; readback staging31/10 | R4 e r4/core-v33-readback.json | IMPLEMENTED | UI→API→Edge→banco autenticado no candidato atual |
| Modelo generativo e custo | Adaptador Gemini/guardrails/Pulso/Cost Governor | Nenhuma ativação | Apenas doubles históricos | Local | wia-trusted-gemini.test.ts | BLOCKED_EXTERNAL | Modelo/tarifa/franquia/teto, secret store e inferência autorizada |
| Playbook de recuperação | Radar→preparação→aprovação→tarefa/auditoria | Preservado sem enviar | Histórico local/SQL/CI | Local e CI descartável31/10 | playbooks.test.ts; assert_proposal_recovery.sql; R4 | IMPLEMENTED | Jornada real autorizada com revisão/replay |
| Clientes/negócios/propostas | CRUD e Mutation Gateway | Sem reimplementação | Contratos e jornadas HTTP com doubles | Local histórico | core-http-tenant-integration.test.ts | IMPLEMENTED | CRUD real, concorrência e reload por tenant |
| Conversas/Realtime | Mensagens ordenadas, deduplicadas e fallback HTTP | Preservados | R2 histórico local | Local | conversation-message.test.ts; R2 | IMPLEMENTED | Paginação completa, publicação e A/B de eventos; flagOFF |
| Meta oficial | WebhookHMAC, vínculoWABA/telefone, envio e recibos | Sem ativação externa | Doubles/SQL/CI históricos | Local e CI | ORKTO_WHATSAPP_E2E.md; R4 | BLOCKED_EXTERNAL | Assets, número, destinatário autorizado, custos e E2E real |
| Templates e conteúdo não textual | Avisos de conteúdo não suportado; envio texto | Sem falsa promessa de suporte | Sem E2E | Local | Meta handlers e migrations51–53 | NOT_TESTED | Contrato oficial de templates, permissões e validação específica |
| Google-only | PKCE, allowlist, session gate e RLS | Sem reduzir controles | HTTPsettings200 e negativos sem sessão em31/10 | Staging histórico389a9c8/core33 | r4/normal-preview-http.json | PASS_STAGING | Reconferir atualidade e completar G01–G12 |
| Login manual do candidato | Proprietário chegou à tela Hoje | Registrado sem extração | Relato direto | Chrome normal31/10 | r4/manual-google-login-owner-report.json | IMPLEMENTED | Identidade/workspace e sessão não reinspecionados |
| Google A/B/refresh/replay | Motor existenteG01–G12 | Não repetir login automatizado recusado | Aquisição bloqueada pelo Google | Google/Chrome | r4/google-browser-rejection.json | BLOCKED_EXTERNAL | Executor legítimo aceito; nenhum cookie/token exportado |
| AsaasB01–B13 | Sandbox, webhook, ciclo nativo e reconciliação | Sem cobrança/ativação | Doubles/SQL/CI históricos | Local/CI | ASAAS_SANDBOX_OWNER_SETUP.md | BLOCKED_EXTERNAL | Customer sintético, canaisOFF, secrets, rodada autorizada |
| Pulso/Central Econômica | Ledger, tarifa efetiva e limites | Sem valores novos | Offline histórico; regressão desta rodada | Local | wia-efficiency.test.ts | IMPLEMENTED | Tarifas/franquias aprovadas e consumo real contabilizado |
| Mobile e acessibilidade | UI responsiva e jornadas fixtureR2 | Sem redesign decorativo | Histórico visual local | Fixture | R2 e browser/journeys | NOT_TESTED | Nova aceitação real com teclado, foco, rede e papéis |
| Banco e recuperação |54 migrations; replayPG17 e restore descartável | Nenhuma migration nova | CI31/10 aprovado | CI descartável | R4/ci-results.json | PASS_LOCAL | Recuperação gerenciada continua não comprovada |
| Preview isolado | Build389a9c8 READY | Somente leitura nesta rodada | Metadados Vercel03/11 | Staging | EvidênciaR5 | PASS_STAGING | Código novo local não está nesse deployment |

## C. Correções e arquitetura

1. Reutilização do roteador T0, registry WIAOS e executor Edge. Helper `wia-operational-read.ts` compartilhado implementa quatro leituras; não há segundo backend, provider novo ou gateway de escrita paralelo.
2. Propostas aguardando resposta precisam de envio não futuro, sem aprovação/rejeição, sem arquivamento e sem retenção vencida. Tarefas de acompanhamento derivam apenas de prazos registrados; não inferem que todo cliente deva ser contatado.
3. “Próximas do fechamento” é apresentado como etapa persistida de negociação, com aviso de que não garante venda. Histórico exige UUID do negócio; nomes não são tratados como identidade.
4. Todas as consultas novas filtram workspace, possuem ordenação estável e limite21 para exibir até20 registros. Cobertura parcial é explícita; texto respeita o contrato de4000 caracteres.
5. Correção de UUID de cliente interpretado como telefone. Solicitações para preparar follow-up não são capturadas indevidamente como consulta de tarefas.
6. Consultas antigas deixam de incluir propostas/clientes arquivados. Registry detecta página parcial; a decisão mostra até30 referências conforme contrato e o registro da ferramenta mantém o conjunto completo permitido.
7. Nenhuma migration, role, grant, preço, franquia, tarifa ou flag externa foi alterada. O deploy das mudanças de código depende de autorização e do acesso staging restabelecido.

## D. Evidências e validação

Recibos desta rodada: `evidence/real-system-2027/r5/`. Resultado inicial não é final: a primeira regressão encontrou classificações indevidas e excesso de referências; correções e nova execução são registradas separadamente. Execução de testes HTTP no sandbox falhou por acesso loopback; somente execução com runtime de teste acessível pode valer como resultado. Não ocultar essas tentativas nem promover seus resultados a homologação real.

Resultado final do código `a03b50f`: **436/436 testes de aplicação e 110/110 testes de ferramentas**, zero falhas, `npm run test:all` exit0. `npm run lint`, `npm run lint:edge` e build Google-only isolado passaram. O build validou frontend, metadados públicos, servidor e smoke HTTP local sem credenciais externas, preservando dist. Há aviso de chunk WebGL maior que500kB; nenhum desempenho mobile real foi certificado.

O [recibo local](evidence/real-system-2027/r5/local-validation-a03b50f.json) registra SHA, contagens, duração, limites e SHA256 dos logs brutos locais ignorados em `.tmp-real-system/`. O [checkpoint remoto somente leitura](evidence/real-system-2027/r5/remote-readonly-checkpoint.json) distingue os metadados Vercel da recusa Supabase. **CI desse SHA ainda NOT_TESTED**; os runs31/10 são históricos. Não houve push ou deploy nesta rodada.

[Secret scan local](evidence/real-system-2027/r5/secret-scan-a03b50f.json): PASS, zero achados bloqueantes ou de revisão. A varredura usa os padrões existentes sobre o checkout e não inspeciona secret stores ou certifica todo o histórico Git.

Evidência histórica preservada: R4 contém runtime389a9c8, core33/readback,54 migrations, Google settings, negativos401, health/ready200, CI PostgreSQL e limites de cada prova. As sessões Google do navegador nunca foram exportadas. O erro do Google foi registrado sem credenciais. PR2 reconfirmada em03/11: OPEN/draft, SHA78497da; não foi modificada nesta rodada.

## E. Integrações externas

Google, Gemini, Meta e Asaas não estão todos homologados end-to-end. Chaves presentes não autorizam gasto/envio, e tabelas vazias não comprovam ausência de secrets. Não usar mocks para promover PASS_PROVIDER_E2E. Não há novo PASS_PROVIDER_E2E nesta rodada.

## F. Segurança

Isolamento workspace nos novos leitores é testado com dados de duas empresas e negação de ID estrangeiro. O registry continua usando as permissões de leitura existentes, negando canal sem permissão antes de consultar. Nenhum role recebeu novos direitos. O helper não chama RPC de mutação, modelo ou fornecedor. O ciclo trusted mantém claim/fingerprint, execução, registro durável e replay sem reconsulta; a prova usa double de persistência, não Postgres real.

O RLS fechado e helpers SECURITY DEFINER foram inspecionados em31/10; as respectivas provas são históricas. A falta de acesso atual impede reauditoria remota. Não modificar políticas para eliminar avisos. G06/G08, replay após revogação e expiração natural ainda precisam das rodadas reais previstas; não forjar JWT ou usar SQL administrativo como substituto.

## G. Experiência e desempenho

Sem alteração visual nesta fatia. O trabalho reduz falha funcional em perguntas operacionais e mostra fontes/limites. Não há nova prova de rede móvel, teclado, acessibilidade ou satisfação de clientes. Build isolado e smoke são checks técnicos, não métrica de latência real. Medir LCP/INP, tempo até Inbox, consulta SQL e resposta WIA somente em jornada identificada e com amostra real; não inventar percentuais.

## H. Custos e operação

Preservados StartR$79,90; ProR$149,90; BusinessR$299,90; ScaleR$599,90; Enterprise sob consulta. Franquias, assentos, conversão de Pulso, tarifa de fornecedores e encerramento de acesso dependem de decisão comercial. A consulta T0 não chama modelo; esse fato não significa custo total de infraestrutura zero. Receita prevista, recebida, custo estimado e confirmado continuam categorias diferentes. Nenhuma cobrança, mensagem externa ou inferência paga foi executada nesta rodada.

## I. Bloqueios e trabalho restante

| Impedimento | Causa | Responsável/intervenção mínima | Autorização | Teste posterior |
|---|---|---|---|---|
| Gestão Supabase staging | Conector negou permissão | Proprietário reconecta conta administradora; escolheu fazer depois | Staging existente, sem novos grants de usuário | Readback sanitizado de migrations, funções, sessão e configuração |
| Google A/B | Google recusou navegador controlado; sessão manual não é sessão do executor | Fluxo OAuth legítimo aceito pelo fornecedor e intervenção humana para login/2FA | Identidades/workspacesA/B existentes | G01–G12; expiração/revogações em rodadas separadas |
| IA real | Sem aprovação específica de modelo/tarifa/Pulso/teto | Proprietário aprova parâmetros e configura secret store | Inferência controlada, sem chave no chat | UI→API→Edge→DB→modelo→auditoria/consumo |
| Meta real | Assets/consentimento/recipient/custos não homologados | Proprietário configura assets oficiais e destinatário de teste | Rodada expressa de envio ao número autorizado | IngressoHMAC, Inbox, envio, providerID e receipt |
| Billing | Customer/canais/secrets não homologados | Conta sandbox, customer exclusivamente sintético, todos os canaisOFF | RodadaB01–B13; nenhuma assinatura legada | Criação, ciclo, replay, reconciliação e encerramento técnico |
| Políticas comerciais | Franquias, assentos, limites e fim de acesso pendentes | Decisão do proprietário e revisão jurídica | Aprovação antes de publicar | Limites/contrato/acesso coerentes |
| Recuperação gerenciada | Capacidade contratada e restore não comprovados | Operador confirma recurso e ambiente descartável autorizado | Ensaio sem restaurar sobre staging/produção | Restore drill e tempos medidos |
| Jornada CRUD/mobile | Implementação não equivale a validação real | Engenharia continua após acesso/auth; testes de concorrência e recuperação | Somente recursos de homologação aprovados | As14 etapas da aceitação, por papel e tenant |

Trabalho de engenharia ainda aberto: paginação completa e recuperação em históricos grandes, gaps de templates Meta, preparo de proposta com contexto e aprovação sem inventar valores, jornadas de edição simultânea e suporte operacional. Não declarar “engenharia completa” por ter fechado apenas esta fatia WIA. Priorizar por defeitos observados, sem criar frameworks ou funcionalidades futuristas.

## J. Critérios de lançamento

`READY_FOR_CLOSED_PILOT=NO`

`READY_FOR_PRODUCTION_CANDIDATE=NO`

`READY_FOR_PUBLIC_SALES=NO`

Para mudar esses estados: completar jornada de14 etapas do pedido, G01–G12, integrações autorizadas, recuperação gerenciada, configuração comercial e revisão jurídica; vincular cada recibo ao SHA/ambiente correto e obter autorização explícita de release. Não fazer merge na PR2 nem publicar em produção automaticamente.
