import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const server = process.env.MOTO_SERVER ?? 'http://127.0.0.1:11470';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: { '@sdk': fileURLToPath(new URL('../../packages/addon-sdk/src', import.meta.url)) },
  },
  server: {
    host: true,
    port: 5173,
    proxy: { '/api': server, '/addons': server },
  },
  build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 900 },
});
