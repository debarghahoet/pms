// Self-tests of the layout-shift probe (11 §12.1): it must catch a late shift, keep shifts across a
// full navigation, ignore changes that move nothing or follow the user's own input, and fail the test.
//
// The pages below exist only inside these tests. The browser intercepts their requests, so they
// never reach the app and nothing here ships with it.
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { installShiftProbe, layoutShiftScore, readShifts } from './support/layout-shift';

declare global {
  interface Window {
    probeDone?: boolean;
    rawShiftEntries?: number;
  }
}

// After the first paint: run a change, then wait two frames so its shift, if any, has been reported.
const afterFirstPaint = (change: string) => `
  addEventListener('load', () => setTimeout(() => requestAnimationFrame(() => {
    ${change}
    requestAnimationFrame(() => requestAnimationFrame(() => { window.probeDone = true; }));
  }), 300));`;

const lateBlock = `
  const late = document.createElement('div');
  late.className = 'late';
  late.dataset.component = 'LateBanner';
  late.textContent = 'Arrived late';`;

const scripts: Record<string, string> = {
  // Async content lands above existing content: the paragraph and the button move. Must be caught.
  'late-banner': afterFirstPaint(`${lateBlock} document.querySelector('main').prepend(late);`),
  // Async content lands after everything else: nothing existing moves. Must stay at zero.
  'append-at-end': afterFirstPaint(`${lateBlock} document.querySelector('main').append(late);`),
  // The user's own click inserts content above, in the click's task: the shift has recent input.
  'click-insert': `
    new PerformanceObserver((list) => { window.rawShiftEntries = (window.rawShiftEntries ?? 0) + list.getEntries().length; })
      .observe({ type: 'layout-shift', buffered: true });
    document.querySelector('button').addEventListener('click', () => {
      ${lateBlock} document.querySelector('main').prepend(late);
      requestAnimationFrame(() => requestAnimationFrame(() => { window.probeDone = true; }));
    });`,
  // Nothing changes.
  still: afterFirstPaint(''),
};

const probeHtml = (script: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Probe page</title>
    <style>
      body { margin: 0; font: 16px/1.5 sans-serif; }
      main { padding: 16px; }
      .late { min-block-size: 120px; }
    </style>
  </head>
  <body>
    <main>
      <p data-component="Existing">Content that is already on screen.</p>
      <button type="button">Act</button>
    </main>
    <script>${script}</script>
  </body>
</html>`;

/** Serves /__probe/<name> from the scripts above, inside the browser only. */
async function serveProbePages(target: Page): Promise<void> {
  await target.route('**/__probe/*', (route) => {
    const script = scripts[new URL(route.request().url()).pathname.split('/').pop() ?? ''];
    return script === undefined
      ? route.fulfill({ status: 404 })
      : route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: probeHtml(script) });
  });
}

async function open(target: Page, name: string): Promise<void> {
  await target.goto(`/__probe/${name}`);
  await target.waitForFunction(() => window.probeDone === true);
}

test.describe('layout-shift probe', () => {
  test('records a late shift that no input caused, and names the moved node', async ({ context }, testInfo) => {
    // A page of its own, so this test can look at the shift without the gate failing it.
    const probed = await context.newPage();
    await installShiftProbe(probed);
    await serveProbePages(probed);
    await open(probed, 'late-banner');

    const shifts = await readShifts(probed);
    await testInfo.attach('detected-shifts.json', { body: JSON.stringify(shifts, null, 2), contentType: 'application/json' });
    expect(shifts.length).toBeGreaterThan(0);
    expect(layoutShiftScore(shifts)).toBeGreaterThan(0);
    expect(shifts.flatMap((s) => s.nodes)).toContain('p[Existing]');
    await probed.close();
  });

  test('keeps the shifts of a document the journey has left', async ({ context }) => {
    const probed = await context.newPage();
    await installShiftProbe(probed);
    await serveProbePages(probed);
    await open(probed, 'late-banner');
    await open(probed, 'still'); // a full navigation: the first document is gone

    const shifts = await readShifts(probed);
    expect(shifts.length).toBeGreaterThan(0);
    expect(shifts.map((s) => s.path)).toContain('/__probe/late-banner');
    expect(shifts.map((s) => s.path)).not.toContain('/__probe/still');
    await probed.close();
  });

  test('stays at zero when late content moves nothing', async ({ page: probed }) => {
    await serveProbePages(probed);
    await open(probed, 'append-at-end');
    expect(await readShifts(probed)).toEqual([]);
  });

  test("ignores a shift caused in the user's own click", async ({ page: probed }) => {
    await serveProbePages(probed);
    await probed.goto('/__probe/click-insert');
    await probed.getByRole('button', { name: 'Act' }).click();
    await probed.waitForFunction(() => window.probeDone === true);
    // The browser did report a shift, with recent input, so the probe's filter is what keeps this at zero.
    expect(await probed.evaluate(() => window.rawShiftEntries ?? 0)).toBeGreaterThan(0);
    expect(await readShifts(probed)).toEqual([]);
  });

  test('the gate fails a test whose page shifts', async ({ page: probed }) => {
    await serveProbePages(probed);
    await open(probed, 'late-banner');
    expect((await readShifts(probed)).length).toBeGreaterThan(0);
    // The body has passed. From here only the gate, at teardown, can fail this test; if it does not,
    // Playwright reports "expected to fail, but passed" and the run fails.
    test.fail(true, 'The layout-shift gate must fail this test at teardown.');
  });
});
