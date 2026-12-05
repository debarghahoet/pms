import { fileURLToPath } from 'node:url';
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { REACT_ARIA_LOCALES } from './spa/locales.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./spa'),
  plugins: [
    react(),
    // Only the React Aria string tables the app uses; spa/locales.ts says why that is en-US for an en-IN page.
    optimizeLocales.vite({ locales: REACT_ARIA_LOCALES }),
  ],
  build: {
    outDir: here('../../dist/spa'),
    emptyOutDir: true,
  },
  server: {
    // The SPA in dev talks to `wrangler dev` (npm run dev:api) on the same paths as in production.
    proxy: {
      '/api': 'http://localhost:8787',
      '/auth': 'http://localhost:8787',
      '/healthz': 'http://localhost:8787',
    },
  },
});
