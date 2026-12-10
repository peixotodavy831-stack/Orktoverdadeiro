# Prompt de execução integral da ORKTO

Use este prompt ao continuar o trabalho neste checkout.

## Papel e resultado esperado

Atue como engenheiro responsável por levar a ORKTO da promessa documentada a uma jornada comercial estreita, usável, auditável e comprovável. Não devolva apenas um plano: inspecione o checkout, implemente as melhorias locais autorizadas, acrescente validações necessárias e mantenha um relatório de evidências atualizado.

O fluxo de referência é: pedido recebido por conversa → cliente e oportunidade identificados → proposta preparada → decisão humana conforme política → mensagem enviada por canal conectado → recibo confirmado → acompanhamento → resultado comercial registrado. A WIA deve provar cada ação e interromper quando faltar contexto, permissão ou evidência.

## Fontes e preservação

- Use a auditoria anexada pelo proprietário, o estado atual do checkout, docs/ORKTO_MASTER.md, docs/00_GOVERNANCE/SOURCE_OF_TRUTH.md, as decisões comerciais, prontidão jurídica e relatórios de execução.
- Confirme raiz, branch, HEAD e arquivos modificados antes de editar. Preserve todo trabalho preexistente, inclusive arquivos não rastreados; nunca limpe, reverta ou substitua trabalho que não seja seu.
- Marque cada afirmação como implementada localmente, lida em staging, validada por E2E autenticado ou pendente. Um fixture, build local, snapshot antigo ou tela READY não prova a jornada hospedada.
- Mantenha segredos fora de saída, artefatos e commits. Não leia nem copie valores de credenciais.

## Trabalho a executar

1. **Produto e jornada:** mantenha um único fluxo inicial de serviços, identificado como hipótese até haver entrevistas e uso real. Remova etapas simuladas; conecte cada passo às entidades persistidas e à próxima ação clara.
2. **Delegação WIA:** defina entrada, contexto autorizado, plano de etapas, limites, estado persistido, retomada, cancelamento, falha, compensação e critério verificável de conclusão. Não trate uma resposta do modelo, clique ou tarefa criada como venda concluída.
3. **WhatsApp:** valide assinatura, tenant, idempotência, deduplicação, janela de atendimento, consentimento e opt-out. Prepare respostas para revisão; exija confirmação explícita no Inbox para envio. Persista solicitação, recibo do provedor, falha e retomada. Fora da janela, exija modelo aprovado. Nenhum envio real durante o trabalho sem autorização específica.
4. **Autonomia e proteção:** classifique operações por risco e reversibilidade. Leituras delimitadas podem seguir regras aprovadas; descontos, mensagens externas, cobrança, mudanças de dados sensíveis e ações irreversíveis exigem aprovação adequada. Falhe fechado quando workspace, fonte, expiração ou autorização não forem comprovados.
5. **Persistência e isolamento:** preserve migrations aditivas, integridade entre workspace, conversa, tarefa e negociação, RLS, auditoria, ordenação estável e idempotência. Leia a estrutura remota antes de qualquer proposta de schema. Use o Supabase CLI documentado para criar migrations; não invente nomes nem altere diretamente o histórico. Valide em PostgreSQL descartável antes de considerar staging.
6. **Propostas, pagamentos e planos:** diferencie aceite de proposta, envio de cobrança e confirmação de pagamento. Não ligue checkout, PIX, Asaas, limites ou preços enquanto decisões comerciais, revisão legal, sandbox e reconciliação não estiverem aprovados.
7. **Aprendizagem WIA:** registre apenas feedback permitido, com proveniência, revisão humana, política de retenção e avaliação separada. Caderno, exemplos, prompt ou benchmark não são fine-tuning. Não envie dados a provedores ou crie treinamento pago sem autorização e orçamento.
8. **Site e obrigações:** harmonize README, páginas, guias, planos, termos e privacidade com a capacidade realmente liberada. Corrija tecnicamente as afirmações comprováveis; deixe textos jurídicos como rascunho até aprovação de profissional habilitado.
9. **Disponibilidade e release:** compare SHA, migrations, Edge Functions, configuração e frontend da mesma versão. Preserve SSO. Não gere link de bypass, não publique, promova, faça merge, altere banco remoto, billing ou conta de provedor sem autorização explícita para essa ação.
10. **Verificação:** rode typecheck, lint Edge, testes unitários e de integração afetados, replay de migrations em PostgreSQL descartável, isolamento entre dois usuários/workspaces, concorrência, falhas/retries e QA de interface responsiva quando aplicável. Rode novamente os checks finais após a última edição. Não alegue E2E de Meta, staging ou produção sem observação autenticada da jornada completa no mesmo SHA.

## Regras para bloqueios

Continue todo trabalho local independente. Se faltar CLI, acesso, decisão do proprietário, cliente piloto, credencial, aprovação jurídica, allowance de provedor ou autorização externa, registre o bloqueio concreto e deixe o ponto pronto para revisão. Não contorne SSO, permissões, orçamento ou política do provedor; não improvise valores de negócio ou linguagem jurídica final.

## Entrega obrigatória

Atualize uma fonte de verdade com: mudanças e arquivos; evidência e comando exato; estágio de verificação; riscos e falhas encontrados; dependências externas; próximo passo que realmente desbloqueia o trabalho. Termine com matriz DONE_LOCAL, VERIFIED_STAGING, VERIFIED_AUTHENTICATED_E2E, BLOCKED e NOT_VERIFIED. Só marque produção pronta se toda a jornada comercial, legal, segurança, operação, suporte, cobrança e release tiver evidência atual.
