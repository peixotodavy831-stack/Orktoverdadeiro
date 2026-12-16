# O que só o dono da conta pode fazer

Tudo abaixo depende de uma conta, chave, pagamento ou decisão sua. O código já trata a ausência de cada item: a função fica desligada e mostra "configuração necessária", sem quebrar o app.

## 1. Colocar o site no ar (bloqueia todo o resto)
- **Vercel**: os projetos `orkto` e `orkto-staging` respondem **402** (cobrança/limite). Regularize o plano em vercel.com → Settings → Billing, ou escolha outra hospedagem.
- **Domínio**: aponte `orkto.com` (ou `.com.br`) e ajuste `APP_URL` e `ALLOWED_ORIGINS`.

## 2. Login com Google no app Android
- Supabase → Authentication → URL Configuration → **Redirect URLs**: adicione `co.orkto.app://auth-callback`.
- Google Cloud → tela de consentimento OAuth: publicar (sair de "teste"), com logo, domínio e links de privacidade.

## 2b. Notificação de mensagem nova no celular (Firebase)

O código já está pronto (app 1.3, `orkto-meta-webhook`, tabela `orkto_push_devices`). Falta a conta do Firebase:

1. Em https://console.firebase.google.com crie um projeto (pode chamar "ORKTO") e adicione um app **Android** com o pacote `co.orkto.app`.
2. Baixe o `google-services.json` e coloque em `android/app/google-services.json` no computador que gera a APK (não precisa ir para o GitHub). Gere a APK de novo.
3. Em Configurações do projeto > Contas de serviço, clique em "Gerar nova chave privada". Cole o conteúdo inteiro do arquivo JSON como segredo `FCM_SERVICE_ACCOUNT_JSON` nas Edge Functions do Supabase (Project Settings > Edge Functions > Secrets). Nunca coloque esse arquivo no GitHub.
4. Aplique a migration `20261215220000_push_devices.sql` e publique de novo a função `orkto-meta-webhook`.

Sem esses passos o app funciona normalmente, só não avisa.

## 3. WhatsApp (Meta)
1. Criar/escolher o app na Meta, a conta empresarial, a WABA e um número de teste da Cloud API.
2. Supabase → Edge Functions → Secrets: `META_APP_ID`, `META_APP_SECRET`, `META_EMBEDDED_SIGNUP_CONFIG_ID`, `META_EMBEDDED_SIGNUP_REDIRECT_URI`, `META_GRAPH_API_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`.
3. Painel Meta: callback `https://<projeto>.supabase.co/functions/v1/orkto-meta-webhook`, com o mesmo verify token, e assinar `messages`.
4. Aprovar um template e preencher `META_TEMPLATE_NAME`, `META_TEMPLATE_LANGUAGE`, `META_TEMPLATE_PARAM_MODE`.
5. Aprovar a tarifa do WhatsApp (`whatsapp_rate_cards`) e ligar `ORKTO_EXTERNAL_MESSAGING_ENABLED=true`.
6. Conferir o webhook publicado, sem mandar mensagem a ninguém: `META_APP_SECRET=... META_WEBHOOK_VERIFY_TOKEN=... node scripts/whatsapp-webhook-probe.mjs https://<projeto>.supabase.co/functions/v1/orkto-meta-webhook`. As duas linhas precisam dar `OK`.
7. Teste real no celular: mandar texto, foto, áudio, localização e um botão para o número de teste; abrir no Inbox; responder; ver os recibos (enviada, entregue, lida).

## 4. WIA (IA)
- Criar a chave no Google AI Studio e colocar `GEMINI_API_KEY` (e `GEMINI_MODEL`) no servidor.
  - Com essa chave na Vercel, liga a "WIA monta a proposta" (Nova proposta → descrever, colar mensagem ou gravar áudio). Opcional: `WIA_QUOTE_PRICE_POLICY=catalog_only` para a WIA nunca sugerir preço fora do catálogo; `WIA_QUOTE_DRAFT_ENABLED=OFF` desliga a função.
- Aprovar tarifas de modelo e franquia de Pulsos (`model_tariffs`, `pulso_policies`) e o teto de gasto.

## 5. Pagamentos (Asaas)
- Sandbox: conta, `ASAAS_API_KEY` e `ASAAS_WEBHOOK_SECRET` nos secrets, depois rodar o roteiro de `docs/05_ENGINEERING/ASAAS_SANDBOX_OWNER_SETUP.md`.
- Produção: KYC aprovado, `ASAAS_ENVIRONMENT=production`, `ASAAS_WALLET_ID` e webhook.
- Confirmar planos, preços e a regra para inadimplência/cancelamento.

## 6. E-mail (Resend)
- Verificar o domínio no Resend (SPF/DKIM/DMARC), criar `RESEND_API_KEY`, definir `RESEND_FROM` e ligar `ORKTO_QUOTE_EMAIL_ENABLED=true`.

## 7. Jurídico / LGPD
- Revisão jurídica de `public/termos.html` e `public/privacidade.html`, com CNPJ, razão social e contato do encarregado (DPO).
- Lista de suboperadores (Supabase, Vercel, Google, Meta, Asaas, Resend), política de uso de IA e consentimento dos contatos no WhatsApp.

## 8. Banco e segurança
- Supabase Pro (backup diário/PITR) antes de dados reais.
- Autorizar o plano de migrations em produção, com backup antes.
- Decidir sobre o incidente antigo de exposição no Preview: rotacionar as chaves de produção ou aceitar o risco.
- Criar o projeto no Sentry e colocar o DSN.
