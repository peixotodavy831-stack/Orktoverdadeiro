import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'node:url';
import {defineConfig, loadEnv} from 'vite';
import { spawnSync } from 'node:child_process';
import { assertStagingBoundary } from './backend/staging-boundary';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * No deploy da Vercel, depois do build do site, gera também o pacote de atualização ao vivo
 * do app Android (dist/download/web-bundle.zip + web-version.json). Se falhar, o site segue.
 */
function liveBundlePlugin() {
  return {
    name: 'orkto-live-bundle',
    apply: 'build' as const,
    closeBundle() {
      if (process.env.VERCEL !== '1' || process.env.ORKTO_LIVE_BUNDLE_CHILD === '1' || process.env.ORKTO_READINESS_ISOLATED_BUILD === '1') return;
      const result = spawnSync(process.execPath, ['scripts/build-android-web.mjs', '--bundle', '--soft'], {
        stdio: 'inherit',
        env: { ...process.env, ORKTO_LIVE_BUNDLE_CHILD: '1' },
      });
      if (result.status !== 0) console.warn('Pacote de atualização ao vivo não gerado.');
    },
  };
}

export default defineConfig(({ mode }) => {
  const isolatedBuild = process.env.ORKTO_READINESS_ISOLATED_BUILD === '1';
  assertStagingBoundary(isolatedBuild ? process.env : { ...loadEnv(mode, projectRoot, ''), ...process.env });
  return {
    envDir: isolatedBuild ? process.env.ORKTO_READINESS_ENV_DIR : projectRoot,
    plugins: [react(), tailwindcss(), liveBundlePlugin()],
    resolve: {
      alias: {
        '@': path.resolve(projectRoot, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) return 'vendor-react';
            if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) return 'vendor-animation';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('node_modules/recharts') || id.includes('node_modules/d3')) return 'vendor-charts';
            if (id.includes('node_modules/three/') || id.includes('node_modules/@react-three/fiber/')) return 'vendor-webgl';
            if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâ€”file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
