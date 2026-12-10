# WIA — contrato da fatia WhatsApp recebida

**Estado:** comportamento implementado no checkout local em 15/11/2026; revisão operacional e publicação pendentes. Não é autorização para habilitar o canal em staging ou produção.

## Entrada aceita

- Evento de mensagem autenticado pelo webhook oficial, com assinatura válida.
- Mensagem de texto recebida, persistida em conversa do workspace correto.
- Modo WhatsApp `assisted` ou `controlled`, sem `human_takeover` ativo.
- Mensagem dentro da janela de atendimento de 24 horas.

## O que a WIA faz automaticamente

1. Lê a mensagem persistida e confirma direção, tipo, workspace e horário.
2. Cria um run determinístico sem chamada de modelo ou custo de inferência.
3. Prepara um texto genérico de resposta e uma ação `request_approval`, vinculados aos IDs da conversa e da mensagem.
4. Registra evento de auditoria e fonte da ação. A mesma mensagem usa IDs/chaves estáveis para evitar duplicatas em redelivery.
5. Expira a aprovação no fim da janela de atendimento.

O texto é um rascunho genérico; não interpreta o conteúdo da mensagem nem deve ser descrito como resposta personalizada pela IA.

## O que continua sob controle humano

- Revisar ou rejeitar o rascunho.
- Aprovar cria somente uma tarefa interna. Não envia WhatsApp, não cria negócio/proposta, não aplica desconto, não cobra e não marca venda como concluída.
- O cartão pode levar o rascunho ainda válido para o campo de composição do Inbox. A pessoa revisa/edita e decide explicitamente se deve enviar; abrir a conversa não envia. O envio usa as validações existentes do canal, incluindo janela, política, limite e confirmação do provider.
- Uma resposta recebida, um recibo `sent` ou uma tarefa criada não devem ser tratados como entrega `delivered`, aceite comercial ou pagamento.

## Pausar e pedir retomada humana

Não criar a ação quando o modo for `manual`, houver tomada humana, o evento não for texto, a mensagem não estiver persistida ou a janela tiver expirado. Se a consulta ou persistência WIA falhar, retornar estado que permita nova tentativa. Webhooks duplicados retomam a gravação idempotentemente.

## Evidência mínima

Run WIA, ação com `sourceIds`, evento `wia.whatsapp_reply.prepared`, registro da mensagem, status de aprovação/tarefa e, se a pessoa decidir enviar, request/recibo do canal com IDs correlacionados. `external_send:false` é uma invariante da preparação. Só o recibo final do provider comprova a entrega correspondente ao estado informado.

## Limites e próximos critérios

- O fluxo só cobre texto recebido e rascunho genérico; mídia e mensagens fora da janela ficam fora.
- O comportamento foi exercitado por fixture local. Isso não valida conta Meta, assinatura real, permissão, persistência no Supabase hospedado, UI autenticada no deployment atual ou entrega real.
- A aprovação hoje gera tarefa interna, mas o esquema do comando atual não relaciona essa tarefa à conversa no banco. A pessoa consegue abrir a conversa a partir do cartão da aprovação; ligação durável tarefa↔conversa precisa de migração SQL aditiva e validação própria antes de prometer continuidade perfeita.
- Antes de ampliar: adicionar teste de banco para corrida/idempotência e validade, verificar identidade/autorização, vincular tarefa à conversa em transação, provar ciclo envio/recibo em ambiente homologado e medir a taxa de conclusão do piloto.
