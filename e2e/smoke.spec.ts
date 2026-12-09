// Smoke journey: the pms-web Worker and its SPA answer as 07 §11.4 and 08 §2.5 set out.
// Tagged @smoke so the deploy workflows can run it against staging and production (08 §13.5).
import { expect, test } from './fixtures';
import { layoutShiftScore, readShifts } from './support/layout-shift';

const strictCsp = ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"];

test('smoke: the app, its health check, the API fallback and deep links', { tag: '@smoke' }, async ({ page, request }) => {
  await test.step('/ renders the SPA with the strict CSP header, and a signed-out visit goes to SCR-01', async () => {
    const res = await page.goto('/');
    expect(res?.status()).toBe(200);
    const csp = res?.headers()['content-security-policy'] ?? '';
    for (const directive of strictCsp) expect(csp).toContain(directive);
    // `/` is Home, the workspace's dashboard: it replaces itself with /home before the session check, so signing in
    // returns there.
    await expect(page).toHaveURL((url) => url.pathname === '/sign-in' && url.searchParams.get('return') === '/home');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  });

  await test.step('/healthz returns 200 JSON, never cached', async () => {
    const res = await request.get('/healthz');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^application\/json/);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(await res.json()).toEqual(expect.any(Object));
  });

  await test.step('an unknown /api route returns a JSON 404', async () => {
    const res = await request.get('/api/x');
    expect(res.status()).toBe(404);
    expect(res.headers()['content-type']).toMatch(/^application\/json/);
    expect(await res.json()).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String), requestId: res.headers()['x-request-id'] } });
  });

  await test.step('a deep link falls back to the SPA, and signing in keeps where it was going', async () => {
    const res = await page.goto('/team/abc');
    expect(res?.status()).toBe(200);
    expect(res?.headers()['content-type']).toMatch(/^text\/html/);
    expect(res?.headers()['content-security-policy'] ?? '').toContain("default-src 'self'");
    await expect(page.locator('#root')).toBeAttached();
    await expect(page).toHaveURL((url) => url.pathname === '/sign-in' && url.searchParams.get('return') === '/team/abc');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  });

  await test.step('CLS is 0.000 across the journey', async () => {
    const shifts = await readShifts(page);
    expect(layoutShiftScore(shifts).toFixed(3)).toBe('0.000');
    expect(shifts).toEqual([]); // and no entry at all; the gate checks this again at teardown
  });
});
