import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@ps/game': fileURLToPath(new URL('../game/index.ts', import.meta.url)) } },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', emptyOutDir: true, target: 'es2022' },
}));
