# Hospedar o ORKTO no Railway

O ORKTO roda como um único serviço Node no Railway: o Express (`dist/server.cjs`) entrega o site e a API `/api/*` na mesma origem. O app Android (Capacitor) só abre esse endereço.

## O que já está pronto no código
- `.railway/railway.ts` (Infraestrutura como Código do Railway): serviço `Orktoverdeiro`, build `npm run build`, start `npm start`, healthcheck `/api/health`.
- O servidor usa a porta `PORT` que o Railway define.
- Sem `PUBLIC_SITE_URL`/`APP_URL`, o build usa o domínio público do serviço (`RAILWAY_PUBLIC_DOMAIN`) nos links canônicos e no sitemap.
- A API aceita chamadas do próprio domínio Railway sem precisar mexer em `ALLOWED_ORIGINS`.
- Node 22 vem de `engines` no `package.json`.

## Passo a passo (dono da conta)
1. Entrar em railway.com com o GitHub e abrir o projeto `striking-integrity` (ou criar um novo projeto **Deploy from GitHub repo** → `peixotodavy831-stack/Orktoverdadeiro`, branch `main`).
2. No serviço: **Settings → Networking → Generate Domain**. Anote o endereço `https://xxxx.up.railway.app`.
3. **Variables** (as `VITE_` precisam existir antes do build):
   - `NODE_ENV=production`
   - `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Supabase → Project Settings → API). O projeto Supabase precisa estar ativo, senão o login não funciona.
   - Opcional: `PUBLIC_SITE_URL`/`APP_URL` quando houver domínio próprio; `GEMINI_API_KEY`, `RESEND_API_KEY` etc. conforme `.env.example`.
   - Nunca colocar `SUPABASE_SERVICE_ROLE_KEY` aqui.
4. Fazer o deploy (o Railway refaz a cada push na `main`). Conferir `https://xxxx.up.railway.app/api/health` → `{"status":"ok","service":"orkto"}`.
5. Supabase → Authentication → URL Configuration: colocar o endereço Railway em **Site URL**/**Redirect URLs**, junto com `co.orkto.app://auth-callback`.

## Apontar a APK para o Railway
No PC (pasta do clone), depois de `git pull`:

```powershell
$env:ORKTO_APP_URL = "https://xxxx.up.railway.app"
npx cap sync android
cd android; .\gradlew.bat assembleDebug
```

A APK sai em `android\app\build\outputs\apk\debug\app-debug.apk`.
