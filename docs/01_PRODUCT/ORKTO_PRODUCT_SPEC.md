# ORKTO — escopo de produto e primeiro piloto

**Estado:** proposta de escopo, 15/11/2026. Não aprova preço, contrato, publicação, integração externa ou uso de dados de cliente.

## Promessa que o estado atual sustenta

ORKTO organiza clientes, oportunidades, propostas e próximos passos para empresas de serviços. A WIA ajuda a compreender o contexto disponível e preparar ações internas para revisão. A promessa de que a WIA recebe uma tarefa comercial e a conclui de ponta a ponta é direção futura; não deve ser apresentada como capacidade já entregue.

O resultado só conta como concluído quando a operação autorizada foi persistida e há evidência do seu estado. Uma resposta da IA, tela preenchida, proposta em rascunho ou tarefa criada não prova que o cliente recebeu uma mensagem, aceitou uma proposta ou pagou.

## Público inicial a validar

**Hipótese de ICP:** pequena empresa de serviços que recebe pedidos de orçamento, prepara propostas e precisa retomar oportunidades. Assistência técnica e manutenção podem servir de exemplos para entrevistas. Essa hipótese está alinhada ao fluxo já modelado no produto, mas ainda não foi validada por entrevistas, uso repetido ou pagamento.

Não generalizar a hipótese para todos os MEIs ou setores. O primeiro ciclo de pesquisa deve registrar perfil, rotina, principal perda de contexto, frequência do problema, solução atual e disponibilidade para testar; não coletar mensagens ou listas de clientes.

## Escopo proposto para o piloto fechado

- Uma empresa, um workspace e um operador proprietário, conforme o protocolo de piloto existente.
- Clientes, catálogo, negócios, propostas e acompanhamento da operação interna.
- WIA para consulta contextual e preparação de ações delimitadas, com proveniência, permissão, validade, aprovação e resultado auditável.
- Inbox para mensagens e estado de canal quando a conexão for habilitada e homologada naquele ambiente.
- WhatsApp, pagamentos, cobrança recorrente, convites de equipe e envio externo não são incluídos como serviço ativo por padrão. Cada um exige gate e evidência próprios.

## Jornada de valor desejada

Pedido recebido → cliente identificado → negócio registrado → proposta preparada → revisão conforme política → mensagem enviada por canal homologado → recibo de entrega → acompanhamento da resposta → resultado registrado.

Essa jornada é um alvo de implementação. No estado local atual, existem partes independentes e uma fatia estreita de WhatsApp descrita no [contrato de delegação WIA](../04_WIAOS/WIAOS_DELEGATION_CONTRACT.md). Ela ainda não representa a jornada autenticada e hospedada completa. A venda por conversa tem gate desligado e a validade do deployment atual não está confirmada.

## Limites de autonomia

| Classe | Comportamento proposto | Evidência necessária |
| --- | --- | --- |
| Consulta e organização | Ler dados permitidos no workspace e preparar um resumo rastreável. | IDs de origem, tenant, ator e cobertura da leitura. |
| Tarefa interna reversível | Preparar e executar somente após a política aplicável; permitir replay idempotente. | Aprovação, tarefa persistida e evento correlacionado. |
| Mensagem externa | Exigir ação explícita no Inbox, canal válido e janela/regra de mensagem aplicável. | Requisição persistida, idempotência, retorno do provider e recibo de estado. |
| Preço, desconto, contrato ou cobrança | Não executar automaticamente no piloto. | Limites aprovados, autorização específica, conciliação e tratamento de falha. |
| Ambiguidade, conflito ou pedido fora da política | Pausar, explicar o motivo e devolver controle à pessoa. | Evento auditável e caminho de retomada seguro. |

## Como medir valor

Contar como sucesso somente uma tarefa autorizada concluída com resultado verificável. No piloto, registrar denominadores e períodos para: tarefas delegadas, concluídas, concluídas dentro da política, falhas/retomadas, mensagens com recibo, tempo humano observado e repetição de uso. Respostas da WIA, cliques, demonstrações e propostas criadas são métricas de atividade, não prova isolada de valor.

Não existem resultados de clientes ou métricas de demanda confirmadas neste documento. Os números de entrevistas/demonstrações no plano de crescimento são metas de pesquisa, não resultados.
