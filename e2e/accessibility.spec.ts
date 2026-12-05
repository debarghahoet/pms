// Accessibility: axe against WCAG 2.2 A and AA (09 §10.2) on every page the app has so far.
// Today that is SCR-01, where a signed-out visit lands; each screen adds its states here as it lands (WI-LL-23).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const wcag22aa = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('SCR-01, the sign-in page, has no axe violations', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(wcag22aa).analyze();
  await testInfo.attach('axe-violations.json', { body: JSON.stringify(results.violations, null, 2), contentType: 'application/json' });
  expect(results.violations).toEqual([]);
  expect(results.passes.length).toBeGreaterThan(0); // axe really ran
});
