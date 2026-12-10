# ORKTO como app no celular (PWA) e caminho para o APK

## O que existe (branch `claude/pwa-1209`)
- `public/manifest.json`: nome ORKTO, `display: standalone`, cor `#0B0B0B`, ícones PNG 192/512 e maskable 512 (símbolo oficial em laranja sobre fundo escuro).
- `public/sw.js`: service worker mínimo. Só mostra `public/offline.html` quando a página não carrega por falta de internet. **Não guarda API, login nem dados do usuário.**
- Registro em `src/main.tsx`, somente em build de produção.
- Ícones em `public/icons/`, gerados a partir de `public/brand/orkto-symbol.svg`.

## Instalar no Android (precisa do site público em HTTPS)
1. Abrir o endereço da ORKTO no **Chrome** do celular.
2. Menu (três pontos) → **Instalar app** (ou "Adicionar à tela inicial").
3. O ícone do triângulo aparece na tela inicial e abre sem barra de endereço.

No iPhone: Safari → Compartilhar → "Adicionar à Tela de Início".

## Verificado nesta branch (localhost, Chromium)
- Service worker ativa; manifesto lido; os 4 ícones respondem 200.
- Sem internet, a navegação mostra "Sem conexão".
- `npm run lint` ok; `npm run test:all`: 478/478 da aplicação (a falha única das ferramentas, `staging-diagnostics` nº 92, já existia antes desta mudança).
- **Não verificado:** instalação num aparelho real e em HTTPS público.

## APK de verdade (próximo passo)
O login é só Google, e o Google bloqueia login dentro de WebView. Por isso o caminho recomendado é **TWA** (Trusted Web Activity, usa o Chrome por dentro):
1. Site público em HTTPS estável (hoje a Vercel responde 402).
2. Gerar o projeto com Bubblewrap (`npx @bubblewrap/cli init --manifest https://SEU-DOMINIO/manifest.json`).
3. Publicar `/.well-known/assetlinks.json` no domínio com o fingerprint da chave de assinatura.
4. `bubblewrap build` gera o `.apk`/`.aab` (precisa de JDK e Android SDK; fazer no computador de vocês ou em CI).

Capacitor/WebView fica descartado enquanto o login for Google-only.
