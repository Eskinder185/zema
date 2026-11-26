import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../../', 'ZEMA_');
  const apiTarget = env.ZEMA_API_PROXY_TARGET || 'http://127.0.0.1:8000';
  return {
    envDir: '../../',
    envPrefix: ['VITE_'],
    plugins: [react(), tailwindcss()],
    worker: { format: 'es' },
    server: {
      port: Number(process.env.ZEMA_WEB_PORT ?? 5173),
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    preview: { port: 4173, proxy: { '/api': { target: apiTarget, changeOrigin: true } } },
    build: { sourcemap: true, target: 'es2022' },
  };
});
