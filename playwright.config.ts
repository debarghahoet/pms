// End-to-end tests (08 §14.1, §14.6; 11 §12.1, §12.6). Chromium only for now: the layout-shift gate
// needs the Layout Instability API, which only Chromium has (11 §12.1).
//
// Local runs build the SPA and start pms-web under `wrangler dev --local` on 127.0.0.1. Nothing
// remote is reached. E2E_BASE_URL points the tests at a deployed environment instead (the deploy
// workflows' smoke step), and then no server is started.
import { defineConfig, devices } from '@playwright/test';
import type { NetProfile } from './e2e/fixtures';

const port = Number(process.env.E2E_PORT ?? 8799); // not 8787, so `npm run dev:api` can keep running
const remote = process.env.E2E_BASE_URL || undefined;
const baseURL = remote ?? `http://127.0.0.1:${port}`;

export default defineConfig<{ netProfile: NetProfile }>({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: 'signed-in/**', // the signed-in run has its own config and server (playwright.signed-in.config.ts)
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // a shift that appears 1 run in 10 is a real timing bug, not a flake (11 §12.1)
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-fast', use: { ...devices['Desktop Chrome'], netProfile: 'fast' } },
    { name: 'chromium-slow', use: { ...devices['Desktop Chrome'], netProfile: 'slow' } },
    { name: 'chromium-360', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 740 }, netProfile: 'slow' } },
  ],
  ...(remote
    ? {}
    : {
        webServer: {
          command:
            'npm run build && npx --no-install wrangler dev --config apps/pms-web/wrangler.toml --local ' +
            `--ip 127.0.0.1 --port ${port} --persist-to .wrangler/e2e --show-interactive-dev-session=false`,
          url: `${baseURL}/healthz`,
          // Never reuse: a server already on the port may be another worktree's, running other code.
          reuseExistingServer: false,
          timeout: 120_000,
          env: { WRANGLER_SEND_METRICS: 'false' },
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
        },
      }),
});
