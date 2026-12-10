import type { CapacitorConfig } from '@capacitor/cli';

// O app Android é uma casca nativa que abre o ORKTO publicado (front + /api na mesma origem).
// Defina ORKTO_APP_URL antes de `npx cap sync` para apontar para outro endereço.
const appUrl = process.env.ORKTO_APP_URL || 'https://orkto.vercel.app';

const config: CapacitorConfig = {
  appId: 'co.orkto.app',
  appName: 'ORKTO',
  // Página local mínima, usada só se o endereço remoto não carregar.
  webDir: 'capacitor-www',
  server: {
    url: appUrl,
    cleartext: appUrl.startsWith('http://'),
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
