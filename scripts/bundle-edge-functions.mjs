// Gera uma cópia autocontida de cada edge function em .deploy/supabase/functions/<nome>/
// (um index.ts só, com os imports locais embutidos). Necessário porque proposal-recovery.ts
// importa backend/orkto-core/radar.ts, fora da pasta da função.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = join(root, '.deploy', 'supabase');
const functions = { 'orkto-core-mutations': true, 'orkto-meta-webhook': false, 'orkto-public-proposals': false };
rmSync(join(root, '.deploy'), { recursive: true, force: true });
const config = ['project_id = "orkto"', ''];
for (const [name, verifyJwt] of Object.entries(functions)) {
  const source = join(root, 'supabase', 'functions', name);
  const target = join(out, 'functions', name);
  mkdirSync(target, { recursive: true });
  await build({ entryPoints: [join(source, 'index.ts')], outfile: join(target, 'index.ts'), bundle: true, format: 'esm',
    platform: 'neutral', target: 'es2022', external: ['@supabase/supabase-js', 'zod', 'npm:*', 'jsr:*'], logLevel: 'warning' });
  cpSync(join(source, 'deno.json'), join(target, 'deno.json'));
  config.push(`[functions.${name}]`, `verify_jwt = ${verifyJwt}`, '');
}
writeFileSync(join(out, 'config.toml'), config.join('\n'));
console.log(`Funções empacotadas em ${out}`);
