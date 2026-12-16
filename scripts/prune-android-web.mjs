// Tira de dist-app o que não deve ir dentro da APK: a própria APK (public/download/orkto.apk)
// e arquivos só do site (SEO, página de download).
import { existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || 'dist-app';
if (!existsSync(join(root, 'index.html'))) {
  console.error(`${root}/index.html não existe: rode "npm run android:web" primeiro.`);
  process.exit(1);
}
for (const entry of ['download', 'baixar.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'guias']) {
  rmSync(join(root, entry), { recursive: true, force: true });
}
if (existsSync(join(root, 'download', 'orkto.apk')) || statSync(join(root, 'index.html')).size === 0) {
  console.error('A APK não pode ir dentro da APK.');
  process.exit(1);
}
console.log(`${root} pronto para o Capacitor.`);
