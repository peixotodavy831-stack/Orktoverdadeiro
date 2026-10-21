# ORKTO Playbooks — Pesquisa de referência (Salesforce Flow / Intercom Fin Procedures)

Data: 2026-10-21
Status: pesquisa concluída (subagente de pesquisa; revisão pendente de validação implementação)
Tipo de doc: `docs/05_ENGINEERING/`

## Finalidade

Embasa o design do **ORKTO Playbooks R1** — playbook de recuperação de propostas
(detectar proposta sem resposta → preparar tarefa interna de follow-up → aguardar
aprovação → executar tarefa interna autorizada → registrar resultado) — com o
comportamento verificado em dois produtos maduros, separando o que foi
**observado em documentação oficial**, o que é **hipótese/inferência** e o que
**não foi verificado**.

## Limitações e método

- Apenas fontes públicas oficiais (help/trailhead/developer.salesforce.com,
  intercom.com/help). Sem contornar autenticação, sem sessões privadas de
  terceiros, sem cópia de código ou interface.
- Data de acesso de todas as fontes: **2026-10-21**.
- Páginas de `help.salesforce.com` são renderizadas por JS e não abrem em fetch
  direto; 4 fontes são "verificação parcial" (via índice de busca) e estão
  marcadas item a item. Nenhuma URL foi inventada.
- **Integração com REA (Reverse Engineer Anything):** esta etapa usou apenas
  documentação pública; a Etapa 4 (análise dos artefatos JS do próprio build
  ORKTO com `rea-agents`) é complementar a este doc e não conflita com ele.

## (a) Comportamento observado

### Produto 1 — Salesforce Flow e componentes adjacentes

**Modelo base.** A unidade de processo é o *Flow*; a instância em execução é o
*Flow Interview*. Tipos catalogados incluem Record-Triggered, Schedule-Triggered
("roda em segundo plano em hora e frequência especificadas para cada record de um
lote"), Screen Flow, Autolaunched, Platform-Event-Triggered, e variantes
dedicadas: *Record-Triggered After Save Orchestration* ("processo multi-etapa,
multi-usuário"), *Record-Triggered After Save Flow Approval Process* ("processo
de aprovação multi-etapa e multi-usuário") e *Autolaunched No Trigger
Orchestration*. Fonte: https://help.salesforce.com/s/articleView?id=sf.flow_concepts_type.htm&language=en_US

**1. Criação de processo — visual builder tipado, versionamento embutido.**
- Flow Builder é canvas visual em *Auto-Layout* (recomendado) ou Free-Form;
  inserção de elementos no "+" de um ponto; Toolbox para variáveis/fórmulas;
  painel Properties por elemento. Fonte:
  https://help.salesforce.com/s/articleView?id=platform.orchestrator_flow_builder.htm&language=en_US&type=5
- O usuário escolhe primeiro o **tipo de flow** e só depois monta o conteúdo.
  Fonte: https://trailhead.salesforce.com/content/learn/modules/record-triggered-flows/build-a-record-triggered-flow
- Barra de botões permanente: status ativo/inativo, tempo desde o save,
  presença de erros/avisos, Undo/Redo, *Version Properties*, Save, **Save As New
  Version**, **Activate** ("um único flow pode ter múltiplas versões; você pode
  ativar uma versão específica, mesmo que não seja a mais recente"). Fonte:
  https://trailhead.salesforce.com/content/learn/modules/flow-basics/meet-flow-builder
- Complexidade do editor é alta; um flow suporta até **50 versões**. Fonte:
  https://help.salesforce.com/s/articleView?id=platform.flow_interviews.htm&language=en_US&type=5
- "Playbook" de vendas no Salesforce: no Sales Engagement (ex-High Velocity
  Sales), *"With cadences, managers can create custom sales playbooks that guide
  sales reps through a defined series of sales steps"* — build visual por
  *tracks* (Main/Positive/Negative), steps de ação com timing; cadence salva
  como *draft* e depois *ativada* para poder receber *targets*. Fontes:
  https://developer.salesforce.com/docs/sales/sales-engagement/overview e
  https://trailhead.salesforce.com/content/learn/modules/standard-cadences-for-sales-engagement/build-a-standard-cadence
- "Playbook Manager" como produto nativo do Sales Cloud: **não verificado em
  docs públicas atuais** (o único "Playbooks" nomeado é produto de terceiro:
  Aurea — https://support.playbooks.aurea.com).

**2. Gatilhos — configurados no elemento "Start", taxonomia de 3 famílias.**
- Record-triggered: Start element com *Object* + *"Trigger the Flow When"*
  (created/updated/created or updated/deleted) + *Condition Requirements* (AND/OR)
  + *"When to Run the Flow for Updated Records"* ("only when a record is updated
  to meet the condition requirements") + *"Optimize the Flow For"* (Fast Field
  Updates / Actions and Related Records / Run Asynchronously). Fonte:
  https://trailhead.salesforce.com/content/learn/modules/record-triggered-flows/build-a-record-triggered-flow
- Taxonomia canônica: *Schedule*, *Platform Event*, *Record*. Fonte:
  https://trailhead.salesforce.com/content/learn/modules/record-triggered-flows/get-started-with-triggered-flows
- Schedule-triggered: roda "para cada record em um lote"; lotes padrão de 200;
  *Default Workflow User* é o running user; deletar o flow cancela recorrências
  futuras. Fonte: https://help.salesforce.com/s/articleView?id=platform.flow_considerations_trigger_schedule.htm&language=en_US&type=5
- Início manual: Screen Flows distribuídos via botões; flows autolaunched têm
  botão **Run** ("roda a versão salva mais recente; mudanças não salvas não
  entram"). Submeter a aprovação: botão **Submit for Approval** ou elemento
  *Action* num flow. Fontes:
  https://help.salesforce.com/s/articleView?id=platform.orchestrator_flow_builder.htm&language=en_US&type=5;
  https://trailhead.salesforce.com/content/learn/modules/business_process_automation/build-an-approval-process

**3. Condições/ações — elementos, ramos e hierarquia "stage → step → flow".**
- Terminologia por **elementos**: Start, Decision, Assignment,
  Get/Create/Update/Delete Records, Action, Subflow, Loop, Screen, Pause/Resume,
  com *connectors*; decisões criam ramos. Fonte:
  https://trailhead.salesforce.com/content/learn/modules/flow-basics/meet-flow-builder
- Flow Orchestration: **Stages** (executam-se sequencialmente) → **Steps**
  (sequenciais ou concorrentes; *Interactive steps* exigem intervenção humana,
  *Background steps* executam autolaunched flow) → **Flows** (cada step roda um
  flow associado; *evaluation flow* define critérios de entrada/conclusão).
  Fonte: https://trailhead.salesforce.com/content/learn/modules/orchestrator-basics/get-to-know-orchestrator
- O **Flow Approval Process** reusa essa modelagem: "Stages, steps e flows são
  os blocos de construção de um flow approval process". Fonte:
  https://help.salesforce.com/s/articleView?id=platform.automate_automated_approvals_concepts_building_blocks.htm&language=en_US&type=5
- Step interativo: 4 modos de início (stage inicia / outro step *Completed* /
  requisitos atendidos / evaluation flow True) e 2 de conclusão equivalentes.
  Fonte: https://help.salesforce.com/s/articleView?id=platform.orchestrator_build_assign_interactive_step.htm&language=en_US&type=5

**4. Aprovações humanas — request → approver → Approve/Reject/Reassign → histórico.**
- Approval Process clássico: steps em cadeia ("quais records avançam até o
  step, a quem atribuir o pedido, se delegados respondem"); ações automáticas
  em 4 ganchos (*initial submission, final approval, final rejection, recall*);
  ativação exige ≥1 step. Fonte: https://help.salesforce.com/s/articleView?id=platform.approvals_getting_started.htm&language=en_US&type=5
- Envio trava o record por padrão; aprovar roda *final approval actions*;
  rejeitar roda *final rejection actions*; aprovação parcial avança ao próximo
  step. Fonte: https://trailhead.salesforce.com/content/learn/modules/business_process_automation/approvals
- Superfícies do aprovador: **in-app notification, e-mail** (inclusive resposta
  por e-mail com `approve/approved/yes` ou `reject/rejected/no`), **Approval
  History** no record, **Chatter**, **Home** (*Items to Approve*, aprovação em
  lote no Classic) e **Slack**. Ações: **Approve, Reject, Reassign**; comentário
  ≤ 4.000 caracteres. Fonte:
  https://help.salesforce.com/s/articleView?id=platform.approvals_processing_approval_requests_parent.htm&language=en_US&type=5
- Nova geração (Flow Approval Process): leva o pedido a pessoa/grupo/fila,
  exige intervenção, "rodeiam com monitoramento de records submetidos e
  identificação de gargalos", "logging detalhado para compliance e auditoria".
  Fontes: building blocks idem +
  https://help.salesforce.com/s/articleView?id=platform.approvals_getting_started.htm&language=en_US&type=5
- Orchestration: step interativo cria **work item** por execução; assignee
  recebe e-mail com link para o record e completa no componente *Orchestration
  Work Guide* na página do record; atribuição por User/Group/Queue/Resource; o
  assignee deve ter acesso ao record. Fontes:
  https://help.salesforce.com/s/articleView?id=platform.orchestrator_build_assign_interactive_step.htm&language=en_US&type=5;
  https://trailhead.salesforce.com/content/learn/modules/orchestrator-basics/get-to-know-orchestrator

**5. Erros — fault paths, e-mails de erro, rollback em lote, backlog de pausadas.**
- Fault connector:"executa当do o elemento de origem resulta em erro; por
  padrão, um erro exibe uma mensagem genérica ao usuário"; recomenda-se screen
  de falha com `{!$Flow.FaultMessage}` ou desviar o fault path de volta ao
  caminho normal. Fonte:
  https://developer.salesforce.com/docs/atlas.en-us.salesforce_vpm_implementation_guide.meta/salesforce_vpm_implementation_guide/vpm_designer_elements_connector_fault.htm
- E-mail de erro com detalhes de tudo que executou e falhou; destinatário
  configurável (*Send Process or Flow Error Email to*: última pessoa que
  modificou OU *Apex Exception Email Recipients*). Fonte:
  https://help.salesforce.com/s/articleView?id=platform.flow_troubleshoot_email.htm&language=en_US&type=5
  (verificação parcial — página JS-rendered; destinatário confirmado
  indiretamente via https://ideas.salesforce.com/s/idea/a0BHp000019OlWzMAK )
- Rollback em lote (schedule): "se um elemento de massa processa vários records
  e alguns falham, **todos os records são revertidos; os bem-sucedidos são
  tentados novamente**"; ao atingir limite diário, envia flow error email.
  Fonte: flow_considerations_trigger_schedule idem.
- Backlog: interviews pausadas = objeto **FlowInterview**, lista *Paused and
  Waiting Interviews*; limite por-org removido (restam limites de storage).
  Fontes: https://help.salesforce.com/s/articleView?id=000388016&language=en_US&type=1
  (2026-06-09); https://help.salesforce.com/s/articleView?id=release-notes.rn_automate_flow_mgmt_remove_paused_interview_limit.htm&language=en_US&release=248

**6. Acompanhamento de resultados — list views de execução/versionamento.**
- Setup > Flows: lista geral com status; *Enhanced Flows List View* com coluna
  *Triggering Object*; visão alternativa *Flow Triggers* no Object Manager
  (flows ativos e inativos por objeto). Fonte:
  https://help.salesforce.com/s/articleView?id=001176948&language=en_US&type=1 (2026-07-03)
- List views dedicadas *"Control Flows, Paused Interviews, and Scheduled
  Actions"* (título verificado; corpo não exibido — verificação parcial).
  Fonte: https://help.salesforce.com/s/articleView?id=platform.flow_monitor_list_views.htm&language=en_US&type=5
- Orquestrações: list views **Orchestration Runs** e **Orchestration Work
  Items**. Fonte: orchestrator-basics idem.
- Consistência de versão na retomada: "se você pausar e o flow for atualizado
  antes do resume, a execução retomada usa a **versão que estava ativa no
  momento da pausa**". Fonte: flow_interviews idem.
- Histórico de aprovação fica no record (*Approval History*). Fonte:
  https://trailhead.salesforce.com/content/learn/modules/approval-process-for-public-sector-solutions/manage-approval-requests

**7. Simulação/publicação — Debug, View Tests, versões e ativação explícita.**
- **Debug**: "testa a versão salva mais recente alimentando dados de amostra e
  revisando o que ele faz"; **View Tests** (record-triggered): cenários que
  rodam automaticamente a cada execução, com mensagens de erro customizadas.
  Fonte: https://trailhead.salesforce.com/content/learn/modules/flow-basics/meet-flow-builder
- Publicação: *Save As New Version* → ativar versão específica; "change sets
  deployam flows como **desativados** por padrão". Fontes:
  https://trailhead.salesforce.com/content/learn/modules/flow-implementation-2/deploy-your-flow-to-production;
  https://trailhead.salesforce.com/content/learn/modules/technical-debt/update-automations
- "Users **sempre rodam a versão ativa**"; "depois de desativar
  flow/versão, waiting interviews **continuam como antes**; não é possível
  deletar flow/versão com waiting interviews associadas". Fontes: flow_interviews idem;
  PDF clássico de diretriz idêntica:
  http://resources.docs.salesforce.com/rel1/doc/en-us/static/pdf/salesforce_cloud_flow_designer_guide.pdf

### Produto 2 — Intercom Fin "Procedures" (+ Workflows + Outbound/Series)

**Modelo base.** Procedures são "fluxos instruccionais" para agente de IA
(estrutura sequencial de passos com gatilho descritivo), distintos de
**Workflows** (canvas visual com botões — "melhor para triagem, CSAT,
roteamento"). Fonte:
https://www.intercom.com/help/en/articles/12495167-fin-procedures-explained

Observações de escopo: **não existe hoje feature "Playbooks" em
Outbound/Series** — o único uso de "playbook" nos docs é o *Fin for Sales*
("Build your playbook": objeto de configuração de qualificação com *Data to
collect* e *Outcomes*/*Conditions to qualify*/*Actions*). Fontes:
https://www.intercom.com/help/en/articles/13927077 e
https://www.intercom.com/help/en/articles/4425207-series-explained
(confirmação do uso histórico de "playbooks" em Outbound: não verificado).

**1. Criação — editor de texto estilo documento, com redação por IA.**
- Caminho: Fin AI Agent > Train > Procedures → + New procedure; opções "**Let
  AI draft your procedure**" (colar descrição/SOP; limite 5.000 caracteres) ou
  "**Create from scratch**". Fonte:
  https://www.intercom.com/help/en/articles/13449439-building-fin-procedures
- Editor de texto: "**Steps definem o fluxo. Você os adiciona digitando @ em
  uma nova linola**"; Tools inseridos dentro de steps; caracteres especiais no
  título quebram salvamento; trigger description ≤ 256 caracteres. Fonte: idem
- Boas práticas: "um step representa uma **unidade significativa de trabalho**;
  poucos steps bem desenhados; verbos concretos (ask, check, send, update,
  escalate); se um humano sem contexto não entende, o Fin também não". Fonte:
  https://www.intercom.com/help/en/articles/13459811-how-to-write-instructions-in-fin-procedures
- Controles determinísticos declarados: "conditions, code, sub-procedures —
  balanço de flexibilidade com controle". Fonte: 12495167 idem.

**2. Gatilhos — "When to use this Procedure" é seção obrigatória + event triggers.**
- Seção obrigatória no topo do editor com instruções de inclusão/exclusão
  ("Trigger if… / Do NOT trigger if…") + "**Train Fin on examples**" (exemplos
  de quando usar/não usar) — "os dois componentes juntos melhoram a
  confiabilidade e reduzem falsos positivos". Fonte: 13449439 idem.
- "Fin avalia cada mensagem do cliente para decidir se a intenção casa com o
  trigger description" (não basta a conversa abrir). Fonte: idem.
- Também: gatilhos por evento, incluindo **Inbox trigger** (início manual por
  um teammate). Fonte: 12495167 idem.
- Filtros: **Audience targeting** e **Channels** (Web/iOS/Android/
  Facebook/WhatsApp/Instagram/SMS/Email/Slack). Fonte: 13449439 idem.

**3. Organização — blocos tipados em linha; Condition só para bifurcações maiores.**
- Vocabulário: **Instruction** (default, linguagem natural), **Condition**
  (IF/ELSE), **Run sub-procedure** (reuso), **Handoff to workflow** (one-way,
  sem retomada), **End**; Tools dentro de steps: data connector, *Read/Update
  attribute*, *Handoff to team/ticket*, *Wait for Webhook*. Fontes: 13449439;
  12495167.
- Restrições: sem aninhamento de Conditions; sem misturar código e linguagem
  natural no mesmo step; sub-procedures são locais; procedures são
  **sequenciais** (sem paralelismo). Fontes: idem.

**4. Aprovações humanas — step "Loop in teammate / agent" (HITL) — achado central.**
- Quando o Fin chega no step HITL: envia mensagem configurável; card "**Fin
  requires your decision**" aparece no inbox; "**Fin espera e não continua a
  procedure** até um teammate agir ou timeout ser excedido". Fonte:
  https://www.intercom.com/help/en/articles/14468561-human-in-the-loop-approvals-for-fin-procedures
- Quem aprova: revisor específico ou equipe; "**Mark as priority**" no inbox; o
  card mostra a **pergunta escrita pelo autor** ("Tell them what you need them
  to decide or do") e **dados de connectors anteriores** para decidir com
  contexto. Fonte: idem.
- Resposta estruturada: "**Response to Collect** fields com data type — use
  **True/False** para decisões (e.g. Approved: Yes/No) e **Text** para abertas
  (e.g. Reason)… ao menos um field obrigatório; timeout e escalation message
  obrigatórios antes de ir live". Fonte: idem.
- Duas saídas para o humano: **(1) Submit a response** (Fin continua;
  resposta fica como nota interna na conversa e é usável em IF/ELSE depois);
  **(2) Take over the conversation** (Fin para; conversa atribuída ao humano).
  Fonte: idem.
- Timeout/SLA: wait time em minutos/horas com **Escalation owner + Escalation
  message** obrigatórios; "**Pause during off-hours**" reinicia o timer no
  horário útil; "respostas do cliente durante o wait não estendem o timeout".
  Fonte: idem.
- Estados de resolução: "**Normal resolution** (respondeu em tempo) / **Assumed
  resolution** (take over) / **Handoff** (timeout)". Diferença chave:
  "Handoff: Fin para e um teammate assume a conversa; HITL: Fin **pausa**,
  espera decisão e **resume**; para o cliente é invisível". Fonte: idem.
- Notificação extra-canal: card também pode postar em **Slack** com botão
  "**Respond**" (procedure name, customer details, pergunta, dados); após ação,
  notificação vira "✅ Resolved" ou "⏳ Expired — No response received";
  "**first response wins** — todas as outras notificações são automaticamente
  atualizadas para Resolved". Fonte: idem.
- Padrão assíncrono alternativo: **Wait for Webhook** ("pausa a procedure e
  espera callback externo — use cases incluem… **approval workflows** — waiting
  for an internal team to approve a refund"); URL de callback **única por
  run**; timeout → escalation + assignee obrigatórios. Fonte:
  https://www.intercom.com/help/en/articles/15563289-using-the-wait-for-webhook-tool-in-fin-procedures

**5. Erros — sem fault path formal; taxonomia de falha + fallback obrigatórios.**
- Falha é sinal de relatório: "**Failure**: número de conversas onde a
  Procedure falhou devido a connector quebrado ou erro de code condition…
  clique abre a view dessas conversas". Fonte:
  https://www.intercom.com/help/en/articles/13170674-report-on-fin-procedures
- Regra de design: "**Sempre trate falhas de connector — adicione um Condition
  depois de cada Data Connector para erros/respostas vazias. Sem fallback, o
  Fin pode escalar inesperadamente**". Fonte: 13449439 idem.
- Degradação: "**Autonomously escalate** — Fin escala se detectar loop, sem
  progresso ou pedido explícito de humano; escalation **sempre fire,
  independentemente de configuração**"; procedure que não completou não é
  cobrada (billing por outcomes). Fonte: 12495167 idem.
- Mecanismo de retry automático por elemento: **não verificado em docs
  públicas**; há apenas o relatório de falha + debug manual.

**6. Acompanhamento de resultados — sinais por procedure + funil no dashboard.**
- 6 sinais por procedure: **Triggered / Pending / Resolved / Handed off /
  Escalated / Failure**, com **drill-down para as conversas** de qualquer
  signal. Fonte: 13170674 idem.
- Custom reports: filter "Fin AI Agent: Procedure triggered is
  Any/[procedure]"; metrics de handoff e "**Fin AI Agent procedures failed**".
  Fonte: idem.
- Dashboard: funil Total conversations → Fin involved/Fin not active →
  outcomes (Fin resolved, **Procedure handoff**, **Human in the loop** —
  desmembrado em *User requested* vs *Rules & guidance* —, Fin escalated) +
  Pending + **Constrained reasons**. Fontes:
  https://www.intercom.com/help/en/articles/11390083-monitor-fin-s-performance-with-clarity-and-confidence;
  https://www.intercom.com/help/en/articles/15599377-update-to-fin-performance-metrics (redefinição 2026-08-31 de "Fin Involved"; Automation Rate = Involvement × Resolution)

**7. Simulação/publicação — três camadas de teste + lifecycle com estados.**
- **Preview**: conversa interativa manual com conteúdo real; "por padrão Data
  Connectors devolvem dados de amostra"; "Conversas de Preview aparecem no
  Inbox mas **são excluídas do reporting**". Fontes:
  https://www.intercom.com/help/en/articles/12599517-run-simulations-for-fin-procedures;
  https://www.intercom.com/help/en/articles/14077180-simulations-vs-batch-tests-vs-previews
- **Simulations**: "AI atua como cliente simulated e julga o resultado segundo
  success criteria… **Simulations nunca chamam sistemas externos**"; com HITL,
  inputs de teammate são pré-carregados (falta de valor required ⇒ tratado como
  timeout com escalation); status Running/Passed/Failed/Queued. Fonte: idem.
- **Batch tests**: até 50 perguntas; "**Datasets usam payload de amostra…
  Procedures e Workflows não são executados; apenas mostra o que teria sido
  triggered**". Fonte:
  https://www.intercom.com/help/en/articles/10521711-batch-test-fin-ai-agent
- Ciclo: **Unsaved changes → Draft (Save) → Live (Set live)**; estados *Draft /
  Live / Live with draft / Paused / Paused with draft*; "**o Fin só usa a
  versão live**"; *Discard changes* volta ao live; **version history** guarda
  apenas versões que foram live (read-only); **rollback restaura como novo
  draft**; **notas de versão obrigatórias (50–500 caracteres)**; "**Pausar não
  perde o draft**". Fonte:
  https://www.intercom.com/help/en/articles/14324571-manage-procedure-versions-and-publishing
- Outbound/Series: estados *live, draft, paused, scheduled*; bulk delete exige
  pausar quando live; Series termina com "Set series live". Fonte: 3292835 e
  4425207 idem.

## (b) Documentação consultada (acesso: 2026-10-21)

Salesforce (27): as URLs numeradas 1–27 na seção (a) acima — tipos de flow,
Start element/trigger taxonomy, approvals clássicos e por Flow, orchestration
stages/steps/work items, fault connector, error email, schedule considerations,
paused/waiting interviews (+ release note), list views de monitoramento (duas
parciais), flow interviews/versionamento, deployment/versões, Sales Engagement
cadences ("custom sales playbooks"), guide PDF clássico.

Intercom (18): building procedures (2026-08-28), procedures explained
(2026-07-17), quick start, writing instructions, simulations, simulations vs
batch vs previews, batch test, **HITL approvals** (achado central), wait for
webhook, versions/publishing, reporting por procedure, reporting template,
monitoring dashboard (2026-10-15), métricas (2026-08-31), Outbound explained,
Series explained, Fin for Sales.

Fontes com verificação **parcial** (página JS-rendered ou corpo não exibido):
approvals_getting_started, approvals building blocks, orchestrator interactive
step, orchestrator_flow_builder, flow_interviews, schedule considerations,
flow_monitor_list_views, flow_troubleshoot_email, fault connector. As demais
foram verificadas por fetch direto.

## (c) Hipóteses/inferências (marcadas; NÃO vieram direto dos docs)

1. **[INFERÊNCIA]** Não há "Playbook Manager" operacional nativo no Sales
   Cloud; o mercado padronizou o modelo executável via (i) gatilhos sobre
   records/agenda, (ii) etapas com guarda de decisão humana, (iii) execução
   observável por instância — nomes de features variam.
2. **[INFERÊNCIA]** Padrão arquitetural convergente: **a execução individual é
   objeto de primeira classe** (Flow Interview; conversa com estado de
   Procedure), habilitando auditoria, pausa/retomada e consistência de versão
   ("retomada usa a versão que estava ativa"). R1 do ORKTO pode adotar essa
   granularidade sem copiar UI.
3. **[INFERÊNCIA]** Estado in-flight é protegido contra edição: Salesforce não
   deleta flow com waiting interviews e congela a versão na retomada;
   Intercom faz fallback quando handoff alvo não existe. "Editar playbook" e
   "execução em andamento" são preocupações separadas por design.
4. **[INFERÊNCIA]** A decisão binária de aprovação é sempre **campo
   estruturado + campo livre** (Booleano + Texto na Intercom; Approve/Reject +
   comentário ≤4.000 chars no Salesforce) — mínimo para determinismo
   downstream.
5. **[INFERÊNCIA]** O billing por outcome da Intercom molda o produto; para
   ORKTO, é argumento para definir a **taxonomia de resultado desde a R1**
   (execução interrompida não conta como cobertura).
6. **[INFERÊNCIA]** "Take over" (Intercom) e "Recall" (Salesforce) indicam
   direito de o humano **abortar** o processo — rejeição documentada com motivo
   é sempre oferecida.
7. **[INFERÊNCIA]** Intercom não publica SLA per-step de Procedure (apenas SLA
   de workspace e "Pause during off-hours"). Para ORKTO R1: SLA de aprovação
   como registro simples, sem prometer alertas complexos.
8. **[INFERÊNCIA]** Salesforce centraliza backlog org-wide (lista única de
   paused interviews); Intercom o resolve no nível da conversa (inbox +
   priority). Para gestão por usuário de negócio, o segundo padrão escala
   melhor.

## (d) Implicações acionáveis para o ORKTO Playbooks R1

1. Nomenclatura de gatilhos em 3 famílias — **"Quando um [registro] é
   criado/editado" / "Em data/hora agendada" / "Início manual"** — e seção
   obrigatória "**Quando usar este Playbook**" no padrão "Que inclui… / Que NÃO
   inclui…" (reduz acionamentos errados).
2. **Gatilho manual é o mínimo viável da R1** (botão de primeira classe, como o
   Run do Salesforce e o Inbox trigger da Intercom); event-driven gradual.
3. **Editor como documento, não canvas** (lição Procedures): steps em texto +
   insert de blocos; canvas só quando houver roteamento por conversa.
4. **Blocos mínimos R1 (5 tipos)**: Instrução, Condição, Aprovação humana
   (HITL), Ação (tarefa interna), Fim. Sem aninhamento de condições na R1.
5. **Aprovação como step dedicado**: card com pergunta em linguagem natural,
   contexto automático (proposta, valor, etapa) e **campos de resposta
   estruturados** (Booleano "Aprovado?" + Texto "Justificativa").
6. **Duas opções de resposta por design**: "Responder" (playbook continua) e
   "Assumir a conversa/tarefa" (playbook para; vira trabalho humano).
7. **Timeout + escalation embutidos no step de aprovação** (nunca globais):
   duration, owner de escalation, mensagem — obrigatórios para sair de draft.
8. **Registro auditável por execução**: toda decisão aprovada/rejeitada grava
   quem, quando, contexto exibido e campos de resposta (análogo Approval
   History / nota interna da conversa).
9. **Estados de resolução explícitos por execução**: **Resolvido / Assumido
   por humano / Escalonado** (taxonomia HITL da Intercom).
10. **Ciclo do playbook com kill switch**: Rascunho → Publicado/Ativo → Ativo
    com rascunho → Pausado, com "Descartar rascunho". **Pausar preserva
    rascunho e execução em andamento continua** (regra verbatim do Salesforce);
    nova execução só se ativo.
11. **Versão + nota obrigatória ao publicar** (padrão Intercom 50–500 chars);
    version history apenas de versões publicadas; rollback como novo draft.
12. **Semântica de falha de execução**: definir logo que ações já executadas
    antes de fala permanecem e toda execução termina em estado explícito (nunca
    silenciosamente incompleta).
13. **Simulador/preview com dados de amostra por padrão**: roda o grafo sem
    tocar dados, marcando cada step como previsto; dados reais só com opt-in
    explícito + aviso; "Simulations nunca chamam sistemas externos" é a regra
    da R1 read-only.
14. **Métricas mínimas R1**: Acionado / Em andamento / Resolvido / Passado
    para humano / Falha com drill-down; execução interrompida não conta como
    cobertura.
15. **Consistência de versão da execução**: execução em curso mantém a versão
    que estava ativa quando começou (padrão Flow Interview) — barato na R1 e
    resolve grande parte da auditoria.
16. **Degradable elegante**: toda ação depende de estado tipado falha nunca
    deixa step sem progresso — sempre termina "resolvido/assumido/escalado".

## Conexão com o código ORKTO existente

- Detecção do gatilho do playbook de recuperação já existe: Radar R1
  (`backend/orkto-core/radar.ts`, `detectUnansweredProposals`) produz o sinal
  "proposta sem resposta".
- Cadência de recuperação, aprovação (`orkto_wia_actions` /
  `orkto_approval_tasks`) e criação de tarefa interna idempotente
  (`orkto_wia_decide_command` → `orkto_tasks`) já estão implementados e
  cobertos em testes.
- Manifestação desta pesquisa na implementação R1: **prévia/validador sem
  efeitos** (item 13), **estados de resolução explícitos** (9, 12), **kill
  switch do playbook** (10), **registro auditável por decisão** (8) e
  **consistência de versão** (15).
