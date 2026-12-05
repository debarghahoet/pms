import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./spa'),
  plugins: [react()],
  build: { outDir: here('../../dist/spa'), emptyOutDir: true },
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
      '/auth': 'http://localhost:8787',
      '/healthz': 'http://localhost:8787',
    },
  },
});
