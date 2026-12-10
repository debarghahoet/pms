// The signed-in end-to-end run: accessibility (axe) and the layout-shift gate on the screens behind sign-in.
// playwright.config.ts cannot reach them: its server is a production build with an empty database. This run starts
// a staging build over a freshly seeded local database (e2e/support/signed-in-server.ts) and signs in as the
// synthetic personas through POST /auth/persona with an access code made at random for the run. No stored secret,
// nothing remote. `npm run e2e:signed-in`; one project at a time: `npm run e2e:signed-in -- --project a11y-360`.
import { defineConfig, devices } from '@playwright/test';
import type { NetProfile } from './e2e/fixtures';
import { ensureRunSecrets, SIGNED_IN_ORIGIN } from './e2e/support/signed-in-env';

// Before anything else: the server and the test workers started from here inherit these.
ensureRunSecrets();

const size = (width: number, height: number) => ({ ...devices['Desktop Chrome'], viewport: { width, height } });

export default defineConfig<{ netProfile: NetProfile }>({
  testDir: './e2e/signed-in',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // a shift that appears 1 run in 10 is a real timing bug, not a flake (11 §12.1)
  workers: process.env.CI ? 4 : 2, // a laptop with other work running copes with two Chromium pages; a runner has four cores
  timeout: 90_000, // a screen takes about 10 s; the rest is slack for a busy runner
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/signed-in' }]] : 'list',
  use: {
    baseURL: SIGNED_IN_ORIGIN,
    trace: 'retain-on-failure',
    // E2E_CHROME_PATH: a Chrome or Chromium already on the machine, where Playwright's own build is not installed.
    ...(process.env.E2E_CHROME_PATH ? { launchOptions: { executablePath: process.env.E2E_CHROME_PATH } } : {}),
  },
  outputDir: 'test-results/signed-in',
  projects: [
    { name: 'a11y-1440', testMatch: 'accessibility.spec.ts', use: { ...size(1440, 900), netProfile: 'fast' } },
    { name: 'a11y-360', testMatch: 'accessibility.spec.ts', use: { ...size(360, 800), netProfile: 'fast' } },
    // a keyboard walk of the main screens: no focus ring is cut by a box around it (ui-standards, States)
    { name: 'focus-1440', testMatch: 'focus-ring.spec.ts', use: { ...size(1440, 900), netProfile: 'fast' } },
    { name: 'focus-360', testMatch: 'focus-ring.spec.ts', use: { ...size(360, 800), netProfile: 'fast' } },
    // slow: slow 4G with a late font and late API answers. late: the same, unthrottled, so the screen is drawn when the font lands.
    { name: 'shift-slow-1440', testMatch: 'layout-shift.spec.ts', use: { ...size(1440, 900), netProfile: 'slow' } },
    { name: 'shift-slow-360', testMatch: 'layout-shift.spec.ts', use: { ...size(360, 800), netProfile: 'slow' } },
    { name: 'shift-late-1440', testMatch: 'layout-shift.spec.ts', use: { ...size(1440, 900), netProfile: 'late' } },
    { name: 'shift-late-360', testMatch: 'layout-shift.spec.ts', use: { ...size(360, 800), netProfile: 'late' } },
  ],
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning e2e/support/signed-in-server.ts',
    url: `${SIGNED_IN_ORIGIN}/healthz`,
    // Never reuse: a server already on the port may be another run's, with other secrets or other code.
    reuseExistingServer: false,
    timeout: 300_000, // a staging build, the migrations and the seed come first
    env: { WRANGLER_SEND_METRICS: 'false' },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
