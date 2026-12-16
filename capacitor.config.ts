import type { CapacitorConfig } from '@capacitor/cli';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// O app Android (1.4+) leva as telas do ORKTO dentro da APK (build em dist-app, `npm run android:web`)
// e conversa com o servidor publicado em ORKTO_APP_URL (/api). Assim abre na hora e funciona
// mesmo com a internet ruim. Para voltar ao modo antigo (casca que abre o site), defina
// ORKTO_SHELL_MODE=remote antes de `npx cap sync`.
const appUrl = process.env.ORKTO_APP_URL || 'https://orkto.vercel.app';
const remoteShell = process.env.ORKTO_SHELL_MODE === 'remote';

// A tela sem conexão (capacitor-www/offline.html) precisa saber para onde voltar.
// O arquivo é gerado aqui para seguir o mesmo ORKTO_APP_URL do `cap sync`.
// O Capacitor sempre roda na raiz do projeto; se a escrita falhar, a tela usa o endereço padrão.
try {
  writeFileSync(join(process.cwd(), 'capacitor-www', 'app-url.js'), `window.ORKTO_APP_URL = ${JSON.stringify(appUrl)};\n`);
} catch {
  /* segue com o app-url.js já existente */
}

const config: CapacitorConfig = {
  appId: 'co.orkto.app',
  appName: 'ORKTO',
  // Telas do ORKTO dentro da APK; no modo remoto, só a página mínima de "sem conexão".
  webDir: remoteShell ? 'capacitor-www' : 'dist-app',
  // Mesma cor do ícone e da abertura: nada de clarão branco entre a abertura e o site.
  backgroundColor: '#0B0B0B',
  server: remoteShell
    ? {
        url: appUrl,
        // Sem internet ou com o site fora do ar, mostra a tela própria do ORKTO
        // (em vez da página de erro do Android) e volta sozinho quando a conexão retorna.
        errorPath: 'offline.html',
        cleartext: appUrl.startsWith('http://'),
        androidScheme: 'https',
      }
    : { androidScheme: 'https' },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // Começa com ícones claros na barra (abertura escura); depois o site ajusta
    // a cor conforme o tema (src/lib/native-shell.ts, plugin OrktoShell).
    SystemBars: { style: 'DARK' },
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
};

export default config;
