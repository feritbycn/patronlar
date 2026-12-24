import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: '/admin/', plugins: [react()], publicDir: '../client/public',
  resolve: { alias: { '@ps/game': fileURLToPath(new URL('../game/index.ts', import.meta.url)) } },
  server: { proxy: { '/admin/api': 'http://127.0.0.1:3000' } },
  build: { target: 'es2022' },
});
