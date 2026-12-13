import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

// Tests never report to Cloudflare and never reach a remote binding (14 §4 standing rules).
process.env.WRANGLER_SEND_METRICS = 'false';

const exclude = ['**/node_modules/**', 'dist/**', '.wrangler/**', '.claude/**'];

export default defineConfig({
  test: {
    projects: [
      // Unit and property tests in Node (08 §14.1).
      { test: { name: 'node', include: ['**/*.test.ts'], exclude: [...exclude, '**/*.worker.test.ts'] } },
      // Worker integration: `*.worker.test.ts` runs in workerd with a local (Miniflare) D1 bound as DB.
      // Storage is isolated per test file. The compatibility date is the newest the bundled runtime accepts.
      {
        plugins: [
          cloudflareTest({
            remoteBindings: false,
            miniflare: { compatibilityDate: '2026-08-22', d1Databases: ['DB'] },
          }),
        ],
        // a file that seeds a database in its `beforeAll` (the seed holds a year of 1:1s and feedback) takes seconds, and several run at once
        test: { name: 'workers', include: ['**/*.worker.test.ts'], exclude, hookTimeout: 30_000 },
      },
    ],
  },
});
