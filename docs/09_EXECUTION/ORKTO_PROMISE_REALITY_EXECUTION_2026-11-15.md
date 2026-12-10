# ORKTO — execução da auditoria de promessa e realidade

**Data:** 15/11/2026 · **Checkout:** `feat/orkto-real-system-2027` · **Base observada:** `a8dfa4c7f4f7c566f7a46ce82e1d2e26f15aa43e`.

**Estado geral:** alterações locais implementadas na fatia descrita abaixo. O checkout já estava amplamente modificado antes desta execução; nenhuma alteração anterior foi revertida. Não houve publicação, alteração remota, acesso a cliente real, geração paga, envio de WhatsApp ou cobrança. `READY_FOR_PRODUCTION_CANDIDATE = NO`.

## O que foi executado

1. **Escopo e público:** adicionados [escopo de produto](../01_PRODUCT/ORKTO_PRODUCT_SPEC.md) e [contrato de delegação WIA](../04_WIAOS/WIAOS_DELEGATION_CONTRACT.md). Empresas de serviços que recebem pedidos de orçamento são uma hipótese inicial, não um ICP validado.
2. **WhatsApp:** o webhook local pode preparar uma revisão WIA somente para texto recebido persistido, modo `assisted`/`controlled`, sem tomada humana e dentro da janela de atendimento. A preparação é determinística, sem chamada de modelo. A ação é idempotente, tem fontes persistidas e expira no fim da janela. Falha de escrita retorna retry ao webhook; duplicata recupera a mesma ação.
3. **Controle no produto:** o cartão WIA identifica a resposta e leva o rascunho ainda válido ao campo editável do Inbox. Aprovação cria uma tarefa interna; abrir a conversa não envia. A pessoa ainda decide e envia pelo Inbox; esta integração nunca envia por conta própria.
4. **Promessa pública e produto:** README agora distingue código WhatsApp/Asaas de serviço externo ativo. Os três guias esclarecem piloto fechado, demonstração fictícia e ausência de envio; CTAs não oferecem cadastro grátis ou envio pela ORKTO. A landing limita o envio autônomo da WIA e o painel deixa de prometer resposta instantânea sem evidência. Rotas antigas de proposta que mostravam assinatura e confirmação local de PIX foram substituídas por aviso de link desativado; o fluxo vigente `/proposta-viva/:token` registra aceite no servidor e não processa pagamento online.
5. **Fonte de verdade:** adicionados este relatório, uma especificação de produto e um contrato WIA; o Master passa a apontar para material existente em vez de manter referências centrais quebradas.
6. **Entrada pública:** landing e tela de autenticação não ficam mais presas ao carregamento da sessão Supabase. O shell privado continua bloqueado até a sessão ser resolvida; a mudança não desativa SSO nem libera área autenticada.

## Jornada real e limite atual

| Etapa | Estado local deste checkout | O que ainda não está comprovado |
| --- | --- | --- |
| Receber texto assinado pelo Meta e persistir na conversa correta | Código existente; integração com a nova ação WIA implementada nesta execução | Conta Meta real, webhook hospedado e persistência remota atuais |
| Preparar uma resposta WIA para revisão | Implementado com texto determinístico genérico, IDs de origem, validade e auditoria | Renderização autenticada no deployment atual e uso por operador real |
| Aprovar/rejeitar | O gateway de decisão existente cria apenas tarefa interna; o rascunho pode ser levado ao Inbox para revisão | Aprovação no mesmo release hospedado e vínculo durável da tarefa à conversa |
| Proposta comercial pública | `/proposta-viva/:token` usa leitura e decisão persistidas; o usuário pode aceitar ou recusar, sem pagamento | Mesmo SHA hospedado e teste real de leitura/aceite/recusa |
| Enviar pelo WhatsApp | Apenas decisão explícita no Inbox, com controles existentes do canal | Credencial/conta conectada, envio real, recibo, falha e retomada |
| Fechar negócio, pagamento e aprendizado | Não realizado por esta fatia | Integração ponta a ponta, reconciliação e valor observado por cliente |

A migration local `20261115235642_wia_task_conversation_link.sql` atualiza o comando transacional para validar o workspace/conversa/mensagem de entrada e gravar `conversation_id` na tarefa. Também recupera vínculos antigos somente quando action, mensagem e conversa persistidas comprovam o mesmo workspace. A asserção SQL agora verifica o vínculo e a recusa de uma mensagem de entrada inexistente. A migration foi criada pela CLI oficial Supabase 3.0.0 com `npm exec --yes --package=supabase@3.0.0 -- supabase migration new wia_task_conversation_link`; não foi aplicada ao remoto. Replay em PostgreSQL 17 ficou bloqueado: este ambiente não tem binários PostgreSQL, Docker nem WSL instalados.

Fora da janela, a política Meta exige seguir o caminho de modelos de mensagem aprovados; o checkout não implementa seleção/aprovação de template nesta fatia. Não ampliar envio para esse caso sem template homologado e validação operacional. [Política oficial WhatsApp Business](https://business.whatsapp.com/policy/preview?lang=pt_BR) · [Referência oficial de templates e status](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/).

## Copy e jurídico

| Ponto | Ação | Estado |
| --- | --- | --- |
| README anuncia checkout e pagamentos Asaas como existentes | Corrigido para dizer que há módulo/código, mas cobrança online está desligada no piloto | Alterado localmente; não publicado |
| Guias públicos de orçamento | CTAs e copy atualizados para piloto/demonstração; envio externo depende de configuração e confirmação da pessoa | Alterados localmente; não publicados |
| Landing page e painel de analytics | Copy WIA limita envio externo autônomo; legenda de tempo de fechamento descreve os timestamps usados | Alterados localmente; não publicados |
| Rotas antigas `/p/:slug` e `?quoteId=` | Removidos formulários que anunciavam assinatura, geração de PIX e “já paguei” apenas na tela; avisam que o link desativado não registra aceite ou pagamento | Endpoints existentes retornam `410 LEGACY_LINK_DISABLED` e `503` para PIX; alteração local, não publicada |
| Termos e privacidade públicos | Mantêm alegações antigas sobre WhatsApp, Asaas, recorrência, fornecedores e retenção | Não alterados; revisão jurídica e factual segue bloqueadora conforme `LEGAL_READINESS.md` |
| Aceite de termos no cadastro | O fluxo atual pode coletar aceite desses textos | Não liberado para cliente real até aprovação. Não substituí conteúdo jurídico por redação improvisada. |
| Preços/limites e checkout ORKTO | Página distingue preço aprovado de contratação; limites/recursos e cobrança seguem pendentes | Nenhuma contratação ou cobrança habilitada |

## Deployment e pesquisa

**Leitura somente consulta em 15/11:** o projeto Vercel `orkto-staging` serve `dpl_DVzRdnXqX7t4szLEmUHNHfWTgquq`, estado `READY`, criado em 14/11, sem `target` e sem SHA Git retornado. O SSO está habilitado para deployments; o ambiente Preview define `VITE_ORKTO_AUTH_MODE=google_pilot` e aponta para o projeto Supabase `ghrjongiodziasupakrk`. Isso verifica configuração de acesso, não paridade do código local com a build servida. Evidência atual: [ORKTO_PREVIEW_AUTH_READBACK_2026-11-15.json](evidence/real-system-2027/r6/ORKTO_PREVIEW_AUTH_READBACK_2026-11-15.json). O erro histórico `402 / DEPLOYMENT_DISABLED` continua sendo evidência da tentativa de publicação de vendas registrada em 14/11, não prova de indisponibilidade de todo Preview.

As duas contas Supabase conectadas responderam `You do not have permission to perform this action` para o projeto `ghrjongiodziasupakrk`; a lista disponível não inclui esse projeto. A migration de vínculo da conversa não foi aplicada e nenhuma Edge Function ou versão web nova foi publicada.

O Supabase staging está `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.166, com 56 migrations aplicadas; as migrations `20261113143102_wia_atomic_completion` e `20261114151736_wia_sales_confirmation` estão presentes. A Edge `orkto-meta-webhook` está ativa na versão 7 (atualizada em 20/10) e não contém o novo helper `wia-review.ts`; a integração WhatsApp implementada localmente **não está nessa função hospedada**. A RPC remota `orkto_wia_decide_command` também insere tarefa sem preencher `orkto_tasks.conversation_id`. O SHA web servido, paridade completa Edge/frontend, WhatsApp remoto e jornada autenticada seguem **NOT_VERIFIED**. Evidência somente leitura: [ORKTO_REMOTE_READBACK_2026-11-15.json](evidence/real-system-2027/r6/ORKTO_REMOTE_READBACK_2026-11-15.json).

Não houve deploy, link de bypass ou mutação remota nesta execução.

Não há piloto executado ou evidência de demanda/pagamento nesta tarefa. As metas no plano de crescimento (entrevistas e demonstrações) continuam metas. Antes de convidar empresa: fechar revisão legal/privacidade e cadastro, selecionar cliente e condições, reativar/publicar Preview no projeto correto e validar a jornada inteira no mesmo SHA, incluindo isolamento, entrada WhatsApp, aprovação, envio explícito, recibo, falha, duplicata e retomada. Depois, medir tarefas verificadas, falhas, tempo humano, repetição e mensagens entregues; não inferir sucesso a partir de respostas ou cliques.

## Verificação local

- `npx tsx --test tests/meta-webhook-handler.test.ts tests/conversation-drafts.test.ts`: **14/14 PASS** com fixture HTTP local bloqueada para rede real e rascunhos isolados por sessão.
- `npx tsx --test tests/wiaos.test.ts tests/wia-sale.test.ts`: **20/20 PASS**; cobre controles da WIA e que preview/venda não fazem cobrança ou escrita sem confirmação.
- `npm run test:all`: **581/581 PASS** — 471 testes do produto e 110 testes de readiness; repetido com acesso local ao loopback para os testes HTTP integrados.
- `npm run lint`: **PASS** (`tsc --noEmit`).
- `npm run lint:edge`: **PASS**.
- `npm run readiness:build`: **PASS** após permitir leitura da junction local de dependências. Frontend, metadados de staging e servidor foram gerados em diretório temporário; smoke do servidor passou e `dist/` ficou preservado. O build avisa que o chunk WebGL tem 889 kB.
- O preview inicial em `http://127.0.0.1:4188` usava chave sintética e modo de autenticação vazio; por isso mostrava formulário de senha que não poderia autenticar. A senha digitada pelo usuário não foi validada nem era a causa demonstrada do erro.
- Após identificar a causa, `Auth.tsx` e o build de readiness foram ajustados: `http://127.0.0.1:4189` mostra aviso de que autenticação/dados não funcionam nesse build e link ao staging Google-only. `npm run readiness:build`: **PASS**, smoke do servidor incluído e `dist/` preservado; a resposta local `/auth` retorna HTTP 200 e o servidor está limitado a `127.0.0.1`. A janela do Chrome estava minimizada e o acesso automatizado ao browser indisponível, então a renderização visual final não foi confirmada por screenshot.
- QA visual fixture-only: o harness compilou e abriu 36 combinações de Hoje, Inbox, Negócios e WIA em 390/768/1280/1440 px e temas claro/escuro; todas passaram as verificações de overflow horizontal, tema aplicado e erros de página. Os roteiros focados `tests/visual/wia-chat-check.mjs` e `tests/visual/wia-sale-check.mjs` passaram **6/6** e **4/4** cenários no Chromium local, com fixtures e sem escritas remotas. O roteiro geral parou numa checagem de interação desatualizada: espera o botão `Criar novo`, ausente da tela atual; portanto, a sequência geral de interações não está totalmente validada.
- `node scripts/readiness/scan-secrets.mjs`: **REVIEW**, 0 bloqueadores e 2 ocorrências da configuração pública Supabase anon no `dist` já existente; nenhum valor secreto foi encontrado.
- `git diff --check`: **PASS**; avisos LF/CRLF são da configuração do checkout.
- Replay aditivo de migrations e `supabase/tests/assert_whatsapp_reply_approval.sql`: **BLOCKED_LOCAL_ENVIRONMENT** por ausência de PostgreSQL 17/Docker/WSL. Os gates agora esperam as 57 migrations locais; replay ainda precisa ocorrer em PostgreSQL 17 descartável.

Esses resultados não são E2E Meta, Supabase remoto, browser autenticado, cliente real ou produção. Os termos jurídicos e a publicação seguem pendentes.

## Estado por nível de evidência

| Estado | Itens |
| --- | --- |
| `DONE_LOCAL` | Prompt integral registrado; contrato/escopo/copy ajustados; resposta WhatsApp de revisão e vínculo tarefa-conversa implementados localmente; migration aditiva criada pela CLI; build, TypeScript, Edge lint e 581 testes automatizados aprovados. |
| `VERIFIED_STAGING` | Somente leituras remotas: projeto ativo, 56 migrations atuais aplicadas, Vercel Preview READY com SSO e Edge v7 sem a integração nova. Isso verifica estado/configuração lidos, não o fluxo do produto. |
| `VERIFIED_AUTHENTICATED_E2E` | Nenhum fluxo autenticado completo observado nesta execução. |
| `BLOCKED` | Replay SQL local sem PostgreSQL 17; revisão legal e decisão de piloto; integração/recibo Meta real; deployment alinhado; qualquer mutação remota ou envio externo. |
| `NOT_VERIFIED` | SHA servido, paridade total do release, jornada autenticada completa, consentimento real, mensagem entregue e resultado/pagamento de cliente. |

Prompt reutilizável executado como checklist: [ORKTO_FULL_EXECUTION_PROMPT_2026-11-15.md](ORKTO_FULL_EXECUTION_PROMPT_2026-11-15.md).
