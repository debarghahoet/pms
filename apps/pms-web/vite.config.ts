import { fileURLToPath } from 'node:url';
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { REACT_ARIA_LOCALES } from './spa/locales.ts';

/** The cascade layers' order, as spa/styles/index.css declares it (11 §13.1). */
export const LAYER_ORDER = '@layer reset, tokens, base, components;';

/**
 * Every built stylesheet starts by declaring the cascade layers' order. A build links the shared chunks' CSS before the entry's
 * (the kit's file comes first), and the minifier drops index.css's own statement as redundant, so without this the first file
 * would set the order to components, tokens, reset, base: the global focus ring and reset would beat every component's rule.
 * Declaring the same order again in a later file changes nothing.
 */
export function layerOrderFirst(): Plugin {
  return {
    name: 'pms-layer-order-first',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.css')) continue;
        const source = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
        if (!source.startsWith(LAYER_ORDER)) file.source = LAYER_ORDER + source;
      }
    },
  };
}

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./spa'),
  plugins: [
    react(),
    // Only the React Aria string tables the app uses; spa/locales.ts says why that is en-US for an en-IN page.
    optimizeLocales.vite({ locales: REACT_ARIA_LOCALES }),
    layerOrderFirst(),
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
