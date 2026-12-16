## Checkpoint R2 — 30/10/2026

Código local final `77634fd` (base R2 `7236ba2` preservada). A R2 prepara invalidação de leituras do Inbox por eventos Supabase. Nenhuma publicação, mensagem Meta, permissão ou configuração remota foi alterada; o E2E oficial continua bloqueado. [Implementação, provas e gates atuais](ORKTO_REAL_SYSTEM_R2.md). **READY_FOR_PRODUCTION_CANDIDATE=NO.**

---

# WhatsApp oficial — estado atual da missão Real System

29/10/2026, código local `939426c`. **BLOCKED_EXTERNAL para E2E Meta real. Nenhuma mensagem enviada nesta rodada.**

Reutilizada a implementação de `codex/orkto-whatsapp-e2e`, já consolidada na base. [Auditoria e evidências históricas de 26/10](WHATSAPP_E2E_RESULT_2026-10-26.md) continuam preservadas; não são nova comprovação de configuração em 29/10.

## Fluxo preservado

Meta HTTPS → HMAC do corpo original → vínculo WABA/phone/workspace → claim/deduplicação → mensagem persistida → Inbox → operador solicita WIA/T0 → aprovação → tarefa interna/auditoria → envio solicitado explicitamente pelo operador → gateway de limites/janela → API oficial → provider message ID → recibo autenticado/vínculo de destinatário.

ACK de aceitação não equivale a entrega ou leitura. Estado incerto não dispara retry cego de envio. Aprovação WIA cria tarefa interna; não anuncia mensagem externa enviada. Nenhuma automação WhatsApp Web/QR/Selenium foi adicionada.

## Matriz desta rodada

| Gate | Evidência | Estado |
|---|---|---|
| Regressão dos contratos de webhook, recebimento e gateway | Suite local com doubles e SQL | REAL_VERIFIED somente local |
| Configuração atual de Meta no secret store | Conector sem vínculo e CLI sem sessão de gerenciamento | BLOCKED_EXTERNAL |
| Handshake Meta válido + WABA/telefone autorizados | Não executado | BLOCKED_EXTERNAL |
| Mensagem real recebida e vista no Inbox | Não executado | BLOCKED_EXTERNAL |
| Envio controlado + receipt real | Não executado; sem autorização específica de envio | BLOCKED_EXTERNAL |
| Realtime privado e reconexão do Inbox | Interface ainda atualiza a fila em 30s quando visível | PARTIAL |

## Preparação exigida

1. Reestabelecer acesso de leitura ao projeto staging `ghrjongiodziasupakrk`; conferir nomes/configuração sem abrir valores de segredo em relatórios.
2. Usar somente app Meta, WABA, telefone e destinatário de teste aprovados. Validar callback HTTPS, challenge e assinatura com o aplicativo oficial.
3. Confirmar consentimento, janela, limites e política de custo; nenhum valor foi criado nesta rodada.
4. Autorizar separadamente uma rodada de envio real controlado; registrar somente IDs sanitizados, timestamps, estados e correlação tenant/provider.
5. Validar recebimento, duplicatas, ordem, reconexão, revogação e recibos no candidato autorizado, sem promover probes negativos a E2E.

Billing comercial e mensagens automáticas permanecem desativados. **READY_FOR_PRODUCTION_CANDIDATE=NO.**

## Atualização 2026-12-14: o que o código cobre agora

- **Respostas de botão e de lista, localização, contato e reação** chegam como texto legível na conversa (antes viravam "tipo não suportado"). O tipo original fica em `metadata.provider_message_type`. Botão, lista, localização e contato geram o rascunho de revisão da WIA; reação não.
- **Foto, áudio, vídeo, documento e figurinha** podem ser abertos no Inbox. O arquivo é buscado na Meta só quando o operador clica (comando `READ_WHATSAPP_MEDIA`, rota `GET /api/conversations/:id/messages/:messageId/media`), com o token da conexão, limite de 16 MB e sem gravar nada. O token só vai para os hosts do CDN da Meta (`fbsbx.com`, `whatsapp.net`, `fbcdn.net`). Mídia com mais de ~30 dias expira na Meta e o app avisa para pedir reenvio.
- **Marcar como lida**: depois de um envio aceito, a última mensagem do cliente é marcada como lida na Meta (tiques azuis). É cortesia: uma falha aqui não altera o envio.
- **Teste do webhook publicado**: `scripts/whatsapp-webhook-probe.mjs` faz o desafio GET e um POST assinado para um número inexistente, sem criar conversa.

Continua dependendo do dono: app/WABA/número na Meta, secrets `META_*`, tarifa aprovada, `ORKTO_EXTERNAL_MESSAGING_ENABLED=true` e o site no ar (ver `docs/ACOES_DO_DONO.md`).

## Atualização 2026-12-15: envio de mídia, Inbox em tempo real e sugestão da WIA

- **Enviar arquivo** (clipe no campo de mensagem): foto JPG/PNG, áudio, vídeo MP4 e PDF/Office até 5 MB. O texto do campo vira legenda. Rota `POST /api/conversations/:id/send-media` → comando `SEND_WHATSAPP_MEDIA`, que passa pela mesma reserva, tarifa, idempotência e recibos do texto. Só dentro da janela de 24 h (mídia não vai por template). O arquivo vai para a Meta e não é guardado no ORKTO; a conversa registra "Imagem enviada: nome".
- **Inbox em tempo real**: migration `20261215190000_inbox_realtime_publication.sql` coloca `orkto_conversations` e `orkto_messages` na publicação `supabase_realtime` (a RLS de membro continua valendo). `VITE_ORKTO_INBOX_REALTIME=ON` no build liga. Sem conexão, volta a atualizar a cada 30 s.
- **Sugerir resposta (WIA)** (ícone de brilho no campo): a WIA recebe as últimas 12 mensagens da conversa e escreve um rascunho no campo. Usa o mesmo caminho de custo e auditoria da WIA (Gemini, tarifa, Pulsos). Nada é enviado sem o operador apertar enviar.
