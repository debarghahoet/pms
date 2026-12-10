// Journeys import { test, expect } from here, not from @playwright/test, so every test gets the
// layout-shift gate automatically (11 §12.1, D96).
import { test as base, expect } from '@playwright/test';
import { installShiftProbe, layoutShiftScore, readShifts } from './support/layout-shift';

/**
 * fast: no throttling. slow: slow 4G, late fonts and late API responses (11 §12.1).
 * late: the same late fonts and late API responses on an unthrottled network, so the screen is already drawn when the
 * font lands (on slow 4G the page itself is late, and the font can arrive before any text shows).
 */
export type NetProfile = 'fast' | 'slow' | 'late';

export const test = base.extend<{ netProfile: NetProfile; layoutShiftGate: void }>({
  netProfile: ['fast', { option: true }],

  layoutShiftGate: [
    async ({ page, browserName, netProfile }, use, testInfo) => {
      if (browserName !== 'chromium') return use(); // the Layout Instability API is not Baseline
      if (netProfile === 'slow') {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditionsByRule', {
          matchedNetworkConditions: [
            {
              urlPattern: '', // every request
              latency: 150, // ms round trip
              downloadThroughput: (1.6 * 1024 * 1024) / 8, // bytes per second
              uploadThroughput: (750 * 1024) / 8,
            },
          ],
        });
      }
      if (netProfile === 'slow' || netProfile === 'late') {
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        await page.route('**/*.woff2', async (route) => { await wait(3000); await route.fallback(); }); // font misses first render
        await page.route('**/api/**', async (route) => { await wait(1200); await route.fallback(); }); // skeletons show; responses land > 500 ms after input
      }
      await installShiftProbe(page);
      await use();
      const shifts = await readShifts(page);
      await testInfo.attach('layout-shifts.json', { body: JSON.stringify(shifts, null, 2), contentType: 'application/json' });
      const cls = layoutShiftScore(shifts).toFixed(3);
      // Stricter than "the sum rounds to 0.000": any entry at all fails (11 §12.1).
      expect(shifts, `layout shifts without recent input: CLS ${cls}, must be 0.000 with no entries`).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
