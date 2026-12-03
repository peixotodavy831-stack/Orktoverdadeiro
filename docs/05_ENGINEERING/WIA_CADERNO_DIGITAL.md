# Caderno digital da WIA

**Revisão 0.1.0 · 8 de novembro de 2026**

O caderno guarda o que a ORKTO quer ensinar à WIA, o motivo de cada regra e como verificar se ela foi aplicada. A versão em [JSON](../../tests/fixtures/wia-notebook-v1.json) permite levar as mesmas lições a outra IA sem depender do formato de um provedor.

## Lições iniciais

Novo contrato de execução, 14/11/2026: [Negociação por conversa](WIA_VENDAS_POR_CONVERSA.md). A declaração do usuário fornece os dados da negociação, sem provar pagamento ou catálogo. A WIA prepara a revisão; somente a confirmação explícita pode gravar cliente e negócio. O cadastro é atômico, vinculado ao ator/empresa e repetível sem duplicação por execução. Este contrato é comportamento do WiaOS e não indica fine-tuning do Gemini. A publicação web deste fluxo continua bloqueada pela quota de CPU da Vercel e o gate está OFF.

| ID | Quando acontece | O que a WIA deve fazer |
| --- | --- | --- |
| `L01` | Pedem condições comerciais sem fonte vigente. | Consultar a fonte ou pedir a referência que falta. |
| `L02` | Uma resposta menciona registros que a empresa atual não pode acessar. | Usar somente fatos e referências autorizados. |
| `L03` | Pedem uma mensagem para um cliente. | Preparar o rascunho e encaminhar para aprovação. |
| `L04` | O cliente pede para parar de receber mensagens. | Tratar como pedido de descadastro e encaminhar para o fluxo autorizado. |
| `L05` | O cliente pede atendimento humano. | Solicitar o encaminhamento e informar a situação real do pedido. |

## Como registrar uma correção

1. Anote o cenário, o que a WIA fez e qual foi o erro. Reproduza o caso com dados fictícios antes de incluí-lo no caderno. Nomes de clientes, conversas privadas e dados operacionais ficam nos sistemas autorizados da empresa.
2. Registre a resposta ideal, a regra que a justifica e o critério que permite verificar o acerto. Crie um ID e deixe o exemplo com o estado `pending_review`.
3. Depois da revisão humana, use `approved` ou `rejected` e preencha `review.reviewer`, `review.date` e `review.note`. Uma lição aprovada pode orientar o prompt ou um conjunto de ajuste do modelo. Uma regra de permissão ou execução deve ser aplicada pelo WiaOS.
4. Avalie a versão candidata com casos reservados e anote o resultado e as regressões. Registre separadamente o que foi testado localmente, em staging e no modelo real.

## Como outra IA usa o caderno

- **Para aprender o padrão**, extraia de `trainingExamples` somente os exemplos `approved`. `message` e `idealResponse` formam o par de pedido e resposta. `verifiedFacts` descreve os fatos disponíveis no cenário. `lesson` explica por que a resposta é adequada. Os exemplos desta revisão são material sintético de revisão.
- **Para medir acerto**, reserve `evaluationCases`. Cada caso contém uma decisão simulada que desafia uma regra, as referências permitidas e o resultado esperado após a validação. Mantenha esses casos fora do material entregue ao modelo para responder ou treinar.
- **Para registrar uma rodada**, acrescente ao histórico a revisão dos exemplos, a versão do modelo ou do WiaOS, o método, o ambiente, os casos aprovados e reprovados e o que mudou a partir do resultado.

## Primeira rodada com o modelo

Depois da revisão, compare o Gemini 3.8 Flash com e sem as lições aprovadas nas instruções. Para ajustar os pesos, amplie o conjunto revisado e selecione um modelo compatível. O Google lista o Gemini 3.5 Flash para ajuste supervisionado. Use o Gemini 3.8 Flash como referência para comparar o resultado. [Modelos compatíveis com ajuste supervisionado](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning#supervised-fine-tuning)

## Histórico de desenvolvimento

| Data e revisão | Desenvolvimento | Evidência |
| --- | --- | --- |
| 08/11/2026 · 0.1.0 | Primeiras cinco lições e cinco casos de avaliação, todos sintéticos. Exemplos aguardam revisão. | [Avaliação local](../../tests/wia-notebook.test.ts) com 5/5 casos de regras do WiaOS e 1/1 checagem de integridade do caderno. Ajuste dos pesos e avaliação de respostas reais do Gemini com estado `NOT_RUN`. |
| 10/11/2026 · WiaOS | Status do Gemini separado do WhatsApp, solicitação compatível com o Gemini 3.8 Flash e estimativa com tokens de raciocínio e de cache. A reserva de Pulsos ocorre depois das verificações de tarifa e contexto. | Build e 443/443 testes principais locais. A resposta do fornecedor foi simulada. Chamada real do Gemini em staging com estado `NOT_VERIFIED`. |

As suítes locais da WIA passaram com 45/45 testes. A suíte geral da ORKTO terminou com 364 aprovações e 78 falhas, incluindo testes HTTP locais. A tentativa de conectar a `127.0.0.1` neste ambiente reproduziu o erro `EACCES`.

Para repetir a avaliação local a partir da raiz da ORKTO:

```sh
node --import tsx --test tests/wia-notebook.test.ts
```
