import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import { headersFile, securityHeaders } from './security-headers.mjs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Emits precache-manifest.json and sw.js (with a content-derived build id so every deploy updates the worker). */
function pwaPlugin(): Plugin {
  return {
    name: 'zema-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const emitted = Object.keys(bundle).filter((f) => !f.endsWith('.map')).map((f) => `/${f}`);
      const extras = ['/theme-init.js', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/manifest.webmanifest'];
      const files = [...new Set([...emitted, ...extras])].sort();
      const build = createHash('sha256').update(files.join('|')).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(process.env.VITE_API_BASE_URL ?? '') });
      this.emitFile({ type: 'asset', fileName: 'precache-manifest.json', source: JSON.stringify({ build, files }, null, 2) });
      const template = readFileSync(resolve(import.meta.dirname, 'src/pwa/sw.template.js'), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replaceAll('__BUILD_ID__', build) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../../', 'ZEMA_');
  const apiTarget = env.ZEMA_API_PROXY_TARGET || 'http://127.0.0.1:8000';
  return {
    envDir: '../../',
    envPrefix: ['VITE_'],
    plugins: [react(), tailwindcss(), pwaPlugin()],
    worker: { format: 'es' },
    server: {
      port: Number(process.env.ZEMA_WEB_PORT ?? 5173),
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    preview: { port: 4173, headers: securityHeaders(env.VITE_API_BASE_URL ?? ''), proxy: { '/api': { target: apiTarget, changeOrigin: true } } },
    build: { sourcemap: true, target: 'es2022' },
  };
});
