// Monta as telas que vão dentro da APK (dist-app) e, com --bundle, o pacote de
// atualização ao vivo que o app baixa sozinho (dist/download/web-bundle.zip).
//
//   node scripts/build-android-web.mjs            -> só dist-app (APK)
//   node scripts/build-android-web.mjs --bundle   -> dist-app + zip + web-version.json em dist/download
//   --soft: se algo falhar, avisa e sai com 0 (não derruba o deploy do site)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const args = new Set(process.argv.slice(2));
const soft = args.has('--soft');

function gitSha() {
  try { return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return ''; }
}

export function webVersion(env = process.env) {
  const sha = (env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || '').slice(0, 12) || gitSha();
  return env.ORKTO_WEB_VERSION || (sha ? `${sha}` : `t${Date.now()}`);
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function run() {
  const version = webVersion();
  const viteBin = join('node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
  execFileSync(viteBin, ['build', '--outDir', 'dist-app', '--emptyOutDir'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, VITE_WEB_VERSION: version, VITE_API_BASE_URL: process.env.VITE_API_BASE_URL || 'https://orkto.vercel.app' },
  });
  execFileSync(process.execPath, ['scripts/prune-android-web.mjs', 'dist-app'], { stdio: 'inherit' });
  if (!args.has('--bundle')) return;

  const files = {};
  for (const file of walk('dist-app')) files[relative('dist-app', file).split('\\').join('/')] = new Uint8Array(readFileSync(file));
  const zip = zipSync(files, { level: 9 });
  const outDir = join('dist', 'download');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'web-bundle.zip'), zip);
  const app = JSON.parse(readFileSync('public/download/app-version.json', 'utf8'));
  const manifest = {
    webVersion: version,
    // menor versão da APK que sabe abrir este pacote (sobe só quando o código nativo muda)
    minVersionCode: Number(app.bundleMinVersionCode ?? app.versionCode),
    zip: '/download/web-bundle.zip',
    sha256: createHash('sha256').update(zip).digest('hex'),
    bytes: zip.length,
  };
  writeFileSync(join(outDir, 'web-version.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Atualização ao vivo ${version}: ${(zip.length / 1048576).toFixed(1)} MB`);
}

try {
  run();
} catch (error) {
  if (!soft) throw error;
  console.warn('Pacote de atualização ao vivo não gerado (o site segue normal):', error instanceof Error ? error.message : error);
}
