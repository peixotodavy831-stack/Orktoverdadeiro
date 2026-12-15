import type { CapacitorConfig } from '@capacitor/cli';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

// O app Android é uma casca nativa que abre o ORKTO publicado (front + /api na mesma origem).
// Defina ORKTO_APP_URL antes de `npx cap sync` para apontar para outro endereço.
const appUrl = process.env.ORKTO_APP_URL || 'https://orkto.vercel.app';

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
  // Página local mínima, usada só se o endereço remoto não carregar.
  webDir: 'capacitor-www',
  // Mesma cor do ícone e da abertura: nada de clarão branco entre a abertura e o site.
  backgroundColor: '#0B0B0B',
  server: {
    url: appUrl,
    // Sem internet ou com o site fora do ar, mostra a tela própria do ORKTO
    // (em vez da página de erro do Android) e volta sozinho quando a conexão retorna.
    errorPath: 'offline.html',
    cleartext: appUrl.startsWith('http://'),
    androidScheme: 'https',
  },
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
