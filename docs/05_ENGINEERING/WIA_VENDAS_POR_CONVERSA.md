# Registrar uma negociação pela conversa

Estado em 14/11/2026: implementado e testado localmente. Migração aplicada no staging; Edge v45 publicada com WIA_SALES_ENABLED=OFF. A publicação web foi recusada pela Vercel por FAIR_USE_LIMITS_EXCEEDED, recurso fluidCpuDuration. O site anterior também responde 402 DEPLOYMENT_DISABLED. A funcionalidade ainda não está disponível no endereço hospedado. A conta informa liberação automática em 14/12/2026 às 12:12:58 BRT. Nenhum plano ou cobrança foi alterado.

## Como será usado após a publicação

Envie no chat: “João Paulo vai comprar um ar-condicionado de 3400 reais de mim”. Outra forma reconhecida é “Registre uma venda para João Paulo: ar-condicionado por R$ 3.400,00”. Este primeiro fluxo usa uma gramática delimitada; pedidos em outros formatos continuam na conversa comum. Perguntas, exemplos e negativas não entram no fluxo de registro.

A WIA prepara cliente, produto e valor em centavos (R$ 3.400,00 = 340000) e exibe “Revisar e registrar negociação”. Até a confirmação nenhum cliente ou negócio é criado. O preparo é determinístico, sem chamada Gemini ou reserva de Pulso; continua sujeito à permissão WIA e à franquia mensal de execuções.

Ao abrir a revisão, o servidor procura clientes ativos da empresa pelo nome, incluindo variações de acento. Se encontrar mais de um, o usuário seleciona o correto pelo telefone. Se não encontrar, pede telefone com DDD e informa que o cadastro será feito junto com o negócio. Uma pesquisa incompleta não autoriza cadastro silencioso. A confirmação usa os dados preparados e salvos no servidor; o navegador não fornece produto, preço ou empresa.

O botão confirma o cadastro real em uma transação: cliente (se novo), negócio, evento e auditoria. Se qualquer parte falhar, tudo é revertido. Repetições retornam o mesmo negócio por execução, mesmo com outra chave de requisição. Campos da tentativa ficam travados após o primeiro envio; para mudar nome, produto ou valor, envie outro pedido. O pedido expira em 24 horas. O servidor confere novamente ator e vínculo ativo com a empresa, inclusive em replay.

“Vai comprar” registra uma oportunidade Em negociação, de valor total informado. Não marca pagamento recebido, não conclui a venda e não envia WhatsApp. Propostas, parcelas, estoque e cobrança não fazem parte deste primeiro fluxo. Depois de salvar, a resposta mostra o ID do negócio; a revisão pode ler o comprovante persistido após recarregar a conversa, sem reenviar o comando.

## Evidência e retomada

464 testes principais e 110 auxiliares passaram; 47 testes focados finais verificaram endpoints/atores/nomes; após o gate de publicação, 26 testes e Edge typecheck passaram. Quatro cenários locais de Chrome verificaram cliente novo/existente, erro, layout desktop/celular e reload sem novo envio. PostgreSQL 17.12 reaplicou as 56 migrações e testou rollback, replay, isolamento, validade e suspensão. Build com smoke do servidor passou. As fixtures de navegador não provam E2E hospedado.

Migração: 20261114151736_wia_sales_confirmation.sql. Readback remoto confirmou 56 migrações, corpo idêntico ao validado localmente e RPC executável apenas pelo serviço. Nenhum João Paulo foi cadastrado no staging durante a validação e nenhuma inferência foi solicitada. Produção não foi alterada.

Para retomar: resolver o bloqueio de CPU da equipe Vercel; publicar frontend/backend em orkto-staging com as variáveis de origem estável e Google pilot; conferir READY, origem e autenticação; atualizar somente o alias orkto-staging-wia-peixoto.vercel.app; só então ativar WIA_SALES_ENABLED=ON no staging. Testar a confirmação autenticada com dados sintéticos autorizados e ler os registros salvos antes de declarar validação hospedada.

Resultado completo: ../09_EXECUTION/evidence/real-system-2027/r5/WIA_SALES_RESULT_2026-11-14.json.
