// The signed-in tests import test and expect from here. `persona` (set per describe with test.use) decides whose
// session the page carries; the layout-shift gate of ../fixtures.ts still runs on every test.
//
// The sign-in is POST /auth/persona, the staging-only route the synthetic personas use (apps/pms-web/src/routes.ts).
// It takes the run's random access code from the environment (support/signed-in-env.ts). Each worker signs a
// persona in once and reuses the session, so a run stays inside the sign-in rate limits.
import type { BrowserContextOptions, Page, PlaywrightWorkerArgs } from '@playwright/test';
import type { Persona } from './routes';
import { test as base, expect } from '../fixtures';
import { runSecret, SIGNED_IN_ORIGIN } from '../support/signed-in-env';

type StorageState = Exclude<NonNullable<BrowserContextOptions['storageState']>, string>;

const TOURS = ['tour.everyone', 'tour.manager', 'tour.admin'] as const;

async function signIn(playwright: PlaywrightWorkerArgs['playwright'], persona: Persona): Promise<StorageState> {
  const api = await playwright.request.newContext({ baseURL: SIGNED_IN_ORIGIN, extraHTTPHeaders: { 'X-PMS-Request': '1', Origin: SIGNED_IN_ORIGIN } });
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await api.post('/auth/persona', {
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        data: { key: persona, accessCode: runSecret('PMS_E2E_ACCESS_CODE'), mode: 'login' },
      });
      if (res.status() === 204) break;
      // the sign-in limits are per minute: wait for the window rather than fail on a busy run
      if (res.status() === 429 && attempt < 6) {
        await new Promise((r) => setTimeout(r, 10_000));
        continue;
      }
      throw new Error(`signing in as ${persona} returned ${res.status()}`);
    }
    // a person who has answered the tour offer is not asked again: answer it, so no screen opens under a dialog
    for (const key of TOURS) {
      const res = await api.post('/api/v1/org/prefs', { data: { key, value: { version: 99, outcome: 'dismissed' } } });
      if (!res.ok()) throw new Error(`setting ${key} for ${persona} returned ${res.status()}`);
    }
    return await api.storageState();
  } finally {
    await api.dispose();
  }
}

export const test = base.extend<{ persona: Persona }, { sessions: (persona: Persona) => Promise<StorageState> }>({
  persona: ['tech_engineer', { option: true }],
  sessions: [
    async ({ playwright }, use) => {
      const cache = new Map<Persona, Promise<StorageState>>();
      await use((persona) => {
        const kept = cache.get(persona) ?? signIn(playwright, persona);
        cache.set(persona, kept);
        return kept;
      });
    },
    { scope: 'worker' },
  ],
  storageState: async ({ persona, sessions }, use) => {
    await use(await sessions(persona));
  },
});

/**
 * Opens a screen and waits until it is settled: every API call answered without an error, no region still loading,
 * and fonts loaded. What is asserted after this (axe, the layout-shift gate) therefore sees the screen as a person does.
 */
export async function openScreen(page: Page, path: string): Promise<void> {
  const failures: string[] = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) failures.push(`${res.request().method()} ${new URL(res.url()).pathname} ${res.status()}`);
  });
  await page.goto(path, { waitUntil: 'load' });
  await expect(page.getByRole('main')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700); // the count-up and the chart draw (400 ms) end, so a late shift would show
  expect(failures, 'the screen made API calls that failed').toEqual([]);
  expect(new URL(page.url()).pathname, 'the persona was sent away from the screen').toBe(path.split('?')[0]);
}

export { expect };
