// Re-runs platform/db's D1 assumption tests against REMOTE staging D1 (WI-LL-01, 08 §14.2).
// Uses tools/spike/wrangler.toml, whose DB binding is remote. Drop the test tables afterwards.
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

process.env.WRANGLER_SEND_METRICS = 'false';

export default defineConfig({
  plugins: [cloudflareTest({
      remoteBindings: true,
      wrangler: { configPath: './tools/spike/wrangler.toml' },
      // The newest date the bundled test runtime accepts (see vitest.config.ts).
      miniflare: { compatibilityDate: '2026-08-22' },
    })],
  test: { include: ['packages/platform/db/d1-assumptions.worker.test.ts'] },
});
