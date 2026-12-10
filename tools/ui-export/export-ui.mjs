// Exports the web app's screens, components and foundations as SVG for Figma, from a running staging-mode app with synthetic data.
//
//   PMS_BASE_URL=http://127.0.0.1:8871 PMS_PERSONA_CODE=<access code> npm run export:ui
//
// Environment:
//   PMS_BASE_URL       where the staging app runs (required); local runs only, there is no remote mode
//   PMS_PERSONA_CODE   the staging persona access code (required); read from the environment, never written anywhere
//   PMS_CHROME_PATH    a Chromium or headless-shell binary, if Playwright's own is not installed
//   PMS_OUT            output folder, default ui-screens
//   PMS_ONLY           only capture screens whose name matches this regular expression (foundations are skipped)
//
// One browser, one page at a time. For each screen: viewport 1440 wide, reduced motion, fonts ready, network idle, animations settled;
// a capture-only stylesheet hides [data-staging-only]; then the page is saved as a PNG and as an SVG (tools/ui-export/serialize.js).
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFoundations } from './foundations.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const base = (process.env.PMS_BASE_URL ?? '').replace(/\/$/, '');
const code = process.env.PMS_PERSONA_CODE ?? '';
if (!base || !code) {
  console.error('Set PMS_BASE_URL (the local staging app) and PMS_PERSONA_CODE (its persona access code).');
  process.exit(2);
}
const out = resolve(root, process.env.PMS_OUT ?? 'ui-screens');
const only = process.env.PMS_ONLY ? new RegExp(process.env.PMS_ONLY) : null;
const serializer = join(here, 'serialize.js');
const VIEWPORT = { width: 1440, height: 900 };
const MAX_HEIGHT = 6000;
// A drawer opened by its address takes focus as if by keyboard and rings its panel; the export draws it as a click leaves it.
const CAPTURE_CSS = '[role="dialog"]:focus-visible{outline-color:transparent!important}[data-staging-only]{display:none!important}html{scrollbar-width:none!important;scrollbar-gutter:auto!important}::-webkit-scrollbar{display:none!important}*{caret-color:transparent!important}';

const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\d+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const log = (...a) => console.log(...a);

const screensDir = join(out, 'screens');
const pngDir = join(screensDir, 'png');
const componentsDir = join(out, 'components');
const foundationsDir = join(out, 'foundations');
if (!only) for (const d of [screensDir, componentsDir, foundationsDir]) rmSync(d, { recursive: true, force: true });
for (const d of [screensDir, pngDir, componentsDir, foundationsDir]) mkdirSync(d, { recursive: true });

const browser = await chromium.launch(process.env.PMS_CHROME_PATH ? { executablePath: process.env.PMS_CHROME_PATH } : {});
const screens = [];
const components = new Map();
const failures = [];

// The API allows 120 requests a minute per person. Stay well under it, so no screen is captured as an error page.
const BUDGET = 70;
let stamps = [];
async function headroom() {
  for (;;) {
    const now = Date.now();
    stamps = stamps.filter((t) => now - t < 60_000);
    if (stamps.length < BUDGET) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function newPage() {
  stamps = [];
  const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion: 'reduce', colorScheme: 'light', bypassCSP: true, deviceScaleFactor: 1 });
  await context.addInitScript({ path: serializer });
  const page = await context.newPage();
  page.on('request', (r) => {
    if (r.url().includes('/api/')) stamps.push(Date.now());
  });
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(60_000); // a busy laptop can answer slowly
  activePage = page;
  return { context, page };
}

/** Fonts ready, network idle, skeletons gone and animations done. */
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300); // the router keeps the old page up for 300 ms before it shows a skeleton
  await page.waitForFunction(() => !document.querySelector('[data-component="skeleton"], [aria-busy="true"]'), null, { timeout: 6000 }).catch(() => {});
  await page.evaluate(async () => {
    for (let i = 0; i < 30; i++) {
      const running = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity);
      if (!running.length) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}
const captureCss = (page) =>
  page.evaluate((css) => {
    if (document.getElementById('pms-export-capture')) return;
    const s = document.createElement('style');
    s.id = 'pms-export-capture';
    s.textContent = css;
    document.head.append(s);
  }, CAPTURE_CSS);

/** The viewport height that shows the whole page: the document's, or a scrolling region's content, whichever is taller. */
const neededHeight = (page) =>
  page.evaluate(() => {
    let need = Math.max(window.innerHeight, document.documentElement.scrollHeight);
    for (const el of document.querySelectorAll('main, [data-page-outlet], div, section')) {
      if (el.scrollHeight <= el.clientHeight + 1 || el.clientHeight < 300) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy === 'auto' || oy === 'scroll') need = Math.max(need, window.innerHeight + (el.scrollHeight - el.clientHeight));
    }
    return Math.ceil(need);
  });

async function capture(page, name) {
  if (only && !only.test(name)) return false;
  await headroom();
  await settle(page);
  if (await page.getByText("We can't reach the PMS right now").count()) throw new Error(`${name} shows the error page (rate limit or a slow server)`);
  await captureCss(page);
  for (let i = 0; i < 2; i++) {
    const h = Math.min(await neededHeight(page), MAX_HEIGHT);
    const cur = page.viewportSize()?.height ?? VIEWPORT.height;
    if (h === cur) break;
    await page.setViewportSize({ width: VIEWPORT.width, height: h });
    await page.waitForTimeout(250);
    await settle(page);
  }
  await page.mouse.move(0, 0).catch(() => {});
  const svg = await page.evaluate(
    (title) => window.pmsUiExport.serialize(document.documentElement, { name: title, bounds: { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } }),
    name,
  );
  await page.screenshot({ path: join(pngDir, `${name}.png`) });
  writeFileSync(join(screensDir, `${name}.svg`), svg);
  screens.push(name);
  await harvest(page);
  await page.setViewportSize(VIEWPORT);
  return true;
}

/** The first instance of each component and variant on screen, saved alone and cropped to its box. */
async function harvest(page) {
  const inventory = await page.evaluate(() => window.pmsUiExport.inventory(document));
  for (const item of inventory) {
    const key = item.variant ? `${item.component}-${item.variant}` : item.component;
    if (components.has(key)) continue;
    const file = `${slug(item.component)}${item.variant ? `-${slug(item.variant)}` : ''}`;
    const svg = await page.evaluate(
      async (index) => {
        const el = document.querySelectorAll('[data-component]')[index];
        return el ? window.pmsUiExport.serialize(el) : null;
      },
      item.domIndex,
    );
    if (!svg) continue;
    components.set(key, file);
    writeFileSync(join(componentsDir, `${file}.svg`), svg);
  }
}

let activePage = null;
/** A named part of the run. With PMS_ONLY set, parts whose name (or whose screens' names) do not match are not run; `always` parts, such as sign-in, are. */
async function step(name, fn, { always = false } = {}) {
  if (only && !always && !only.test(name) && !only.test(`${name}-`)) return;
  try {
    await fn();
  } catch (e) {
    failures.push(`${name}: ${String(e.message).split('\n')[0]}`);
    if (process.env.PMS_DEBUG && activePage) await activePage.screenshot({ path: join(out, `debug-${slug(name)}.png`) }).catch(() => {});
    log(`  skipped ${name}: ${String(e.message).split('\n')[0]}`);
  }
}

const go = async (page, path) => {
  await headroom();
  await page.goto(base + path);
  await settle(page);
  if (await page.getByText("We can't reach the PMS right now").count()) {
    await new Promise((r) => setTimeout(r, 20_000)); // rate limited: wait out the window, then once more
    stamps = [];
    await page.goto(base + path);
    await settle(page);
  }
};

async function personaLabels() {
  const res = await fetch(`${base}/auth/personas`);
  const body = await res.json();
  return new Map(body.items.map((p) => [p.key, p.label]));
}

async function signIn(page, label) {
  await go(page, '/sign-in');
  await page.locator('[data-component="select"] button').first().click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await page.locator('input[name="accessCode"]').fill(code);
  await page.getByRole('button', { name: 'Sign in as this persona' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'));
  await settle(page);
}

const hasDialog = (page) => page.locator('[role="dialog"], [role="alertdialog"]').first().isVisible().catch(() => false);
async function closeOverlay(page) {
  for (let i = 0; i < 3 && (await page.locator('[role="dialog"], [role="alertdialog"], [role="menu"], [role="tooltip"]').first().isVisible().catch(() => false)); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
}

/** Opens the drawer of the first link that leads to one, as a click does, captures it, and closes it. */
const DRAWER_LINKS = ['person', 'detail', 'objective', 'target', 'request', 'figure', 'dept', 'edit', 'cycle'].map((k) => `main a[href*="${k}="]`).join(', ');
async function drawerFromFirstLink(page, name) {
  const link = page.locator(DRAWER_LINKS).first();
  if (!(await link.count())) return;
  const href = await link.getAttribute('href');
  if (!href) return;
  const dialog = page.locator('[role="dialog"]').first();
  // a plain mouse press where the link is (rows rise in on load, so a checked click can wait a long time on a busy machine)
  await link.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const box = await link.boundingBox();
  if (box) await page.mouse.click(box.x + Math.min(box.width / 2, 24), box.y + box.height / 2);
  const opened = await dialog.waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
  if (!opened) {
    await go(page, href);                                   // drawers live in the address
    await dialog.waitFor({ state: 'visible', timeout: 8000 });
  }
  await capture(page, name);
  await closeOverlay(page);
}
/** Opens the first "new / add / schedule" action on the page when it opens a dialog or drawer. */
async function actionDialog(page, name) {
  const btn = page.locator('main button, main a').filter({ hasText: /^\s*(new|add|schedule|ask|create|invite|give)\b/i }).first();
  if (!(await btn.count())) return;
  await btn.click({ timeout: 10000 });
  await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 8000 });
  await capture(page, name);
  await closeOverlay(page);
}

/** A list page: its default view, each tab, then a drawer and an action dialog from the first view. */
async function areaPass(page, area, path) {
  await go(page, path);
  const tabs = await page.locator('main [role="tab"]').allTextContents();
  const labels = tabs.map((t) => slug(t));
  const active = await page.locator('main [role="tab"][aria-selected="true"]').first().textContent().catch(() => null);
  await step(`${area}-${active ? slug(active) : 'default'}`, () => capture(page, `${area}-${active ? slug(active) : 'default'}`));
  await step(`${area}-drawer`, () => drawerFromFirstLink(page, `${area}-${active ? slug(active) : 'default'}-drawer`));
  await step(`${area}-new`, () => actionDialog(page, `${area}-new`));
  for (let i = 0; i < labels.length; i++) {
    if (area === 'home') break; // the quarter picker only re-cuts the same page
    if (labels[i] === slug(active ?? '')) continue;
    const name = `${area}-${labels[i]}`;
    await step(name, async () => {
      await go(page, path);
      await page.locator('main [role="tab"]').nth(i).click();
      // the old page stays up until the new one has its data, so wait for the tab to be the selected one
      await page.waitForFunction((n) => document.querySelectorAll('main [role="tab"]')[n]?.getAttribute('aria-selected') === 'true', i);
      await page.waitForTimeout(400);
      await settle(page);
      await capture(page, name);
      await step(`${name}-drawer`, () => drawerFromFirstLink(page, `${name}-drawer`));
    });
  }
}

/** The first link on the current page whose address matches, as a path. */
const firstHref = (page, pattern, nth = 0) =>
  page.evaluate(
    ([src, n]) => {
      const re = new RegExp(src);
      const hits = [...new Set([...document.querySelectorAll('a[href]')].map((x) => x.getAttribute('href') ?? '').filter((h) => re.test(h)))];
      return hits[n] ?? null;
    },
    [pattern.source, nth],
  );

async function detailPage(page, from, pattern, name, nth = 0) {
  await go(page, from);
  await page.waitForFunction((src) => [...document.querySelectorAll('a[href]')].some((a) => new RegExp(src).test(a.getAttribute('href') ?? '')), pattern.source, { timeout: 10_000 }).catch(() => {});
  const href = await firstHref(page, pattern, nth);
  if (!href) throw new Error(`no link matching ${pattern} on ${from}`);
  await go(page, href);
  await capture(page, name);
}

/** Answers the tour's offer with "Not now", if it appears, so it does not sit over the screens that follow. */
async function dismissOffer(page) {
  await page.waitForTimeout(1500);
  if (await hasDialog(page)) await page.getByRole('button', { name: 'Not now' }).click().catch(() => closeOverlay(page));
  await closeOverlay(page);
}

/** The tour's offer (a small dialog, shown once after sign-in) and its first step, when the person has not seen it yet. */
async function tourOverlay(page) {
  await step('overlay-tour-offer', async () => {
    await page.waitForTimeout(1500); // the offer opens once the person's preferences are read
    if (await hasDialog(page)) {
      await capture(page, 'overlay-tour-offer');
      await page.getByRole('button', { name: /start the tour/i }).click();
    } else {
      // a person who has already answered the offer starts the tour from the person menu's Help section instead
      await page.locator('[data-tour="shell.person"]').first().click();
      await page.waitForTimeout(300);
      await page.getByRole('menu').getByRole('menuitem').filter({ hasText: /tour/i }).first().click();
    }
    await page.waitForTimeout(600);
    await capture(page, 'overlay-tour-step');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await closeOverlay(page);
  });
}

async function overlays(page) {
  await go(page, '/home');
  await step('overlay-tooltip', async () => {
    // a KPI tile's info icon: a press opens its tooltip at once, with no hover delay to wait out
    await go(page, '/one-on-ones');
    // keyboard focus opens it at once and keeps it open; a press would close it when the pointer moves off for the capture
    await page.keyboard.press('Shift');
    await page.locator('main [data-component="info-tip"] button').first().focus({ timeout: 10000 });
    await page.locator('[role="tooltip"]').first().waitFor({ state: 'visible', timeout: 8000 });
    await capture(page, 'overlay-tooltip');
    await closeOverlay(page);
  });
  await step('overlay-menu-person', async () => {
    await page.locator('[data-tour="shell.person"]').click();
    await page.locator('[role="menu"]').first().waitFor({ state: 'visible' });
    await capture(page, 'overlay-menu-person');
    await closeOverlay(page);
  });
  await step('overlay-select', async () => {
    await go(page, '/goals');
    await page.locator('main [data-component="filter-select"] button').first().click({ timeout: 10000 });
    await page.locator('[role="menu"], [role="listbox"]').first().waitFor({ state: 'visible', timeout: 8000 });
    await capture(page, 'overlay-select');
    await closeOverlay(page);
  });
}

// ------------------------------------------------------------------------------------------------------------------ run
log(`Exporting from ${base} to ${out}`);
const labels = await personaLabels();
const need = (key) => labels.get(key) ?? key;

// public pages, with no session
{
  const { context, page } = await newPage();
  for (const [name, path] of [
    ['sign-in-default', '/sign-in'],
    ['sign-in-signed-out', '/signed-out'],
    ['sign-in-session-ended', '/session-ended'],
    ['sign-in-no-access', '/no-access?reason=no_access'],
    ['sign-in-failed', '/no-access?reason=failed'],
  ]) {
    await step(name, async () => {
      await go(page, path);
      await capture(page, name);
    });
  }
  await context.close();
}

// employee and manager: their homes
for (const [name, key] of [
  ['home-employee', 'tech_engineer'],
  ['home-manager', 'tech_manager'],
  ['home-leadership', 'leadership_viewer'],
]) {
  const { context, page } = await newPage();
  await step(name, async () => {
    await signIn(page, need(key));
    if (name === 'home-employee') await tourOverlay(page);
    await dismissOffer(page);
    await go(page, '/home');
    await capture(page, name);
  });
  if (name === 'home-employee') {
    await step('employee-areas', async () => {
      await go(page, '/goals');
      await capture(page, 'goals-employee');
      await go(page, '/reviews');
      await capture(page, 'reviews-employee');
    });
  }
  await context.close();
}

// admin: every area, then the overlays and details
{
  const { context, page } = await newPage();
  await step('admin sign-in', async () => {
    await signIn(page, need('hr_admin_a'));
    await dismissOffer(page);
  }, { always: true });
  await overlays(page);
  await step('home-admin', async () => {
    await go(page, '/home');
    await capture(page, 'home-admin');
  });
  for (const [area, path] of [
    ['goals', '/goals'],
    ['targets', '/targets'],
    ['one-on-ones', '/one-on-ones'],
    ['feedback', '/feedback'],
    ['reviews', '/reviews'],
    ['insights', '/insights'],
    ['people', '/people'],
  ]) {
    await step(area, () => areaPass(page, area, path));
  }
  await step('tasks', async () => {
    await go(page, '/tasks');
    await capture(page, 'tasks-default');
  });
  await step('me', async () => {
    await go(page, '/me');
    await capture(page, 'me-default');
  });
  await step('feedback-settings', async () => {
    await go(page, '/feedback/settings');
    await capture(page, 'feedback-settings');
  });
  await step('kit-gallery', async () => {
    // every card, KPI strip, bar list and summary row variant on one page (staging builds only), so each is harvested
    await go(page, '/_kit');
    await capture(page, 'kit-gallery');
  });
  await step('outcome-not-found', async () => {
    await go(page, '/no-such-page');
    await capture(page, 'outcome-not-found');
  });
  await step('one-on-ones-meeting', () => detailPage(page, '/one-on-ones', /^\/one-on-ones\/meetings\//, 'one-on-ones-meeting'));
  await step('feedback-respond', () => detailPage(page, '/feedback?tab=give', /^\/feedback\/respond\//, 'feedback-respond'));
  await step('feedback-results', async () => {
    // the results page of a request the person made: its id is in the row's link
    await go(page, '/feedback?tab=requested');
    const id = await page.evaluate(() => {
      const a = document.querySelector('main a[href*="request="]');
      const m = a && /request=([0-9a-f-]{36})/.exec(a.getAttribute('href') ?? '');
      return m ? m[1] : null;
    });
    if (!id) throw new Error('no request on the Requested tab');
    await go(page, `/feedback/results/${id}`);
    await capture(page, 'feedback-results');
  });
  await step('reviews-review', () => detailPage(page, '/reviews', /^\/reviews\/[0-9a-f-]{36}$/, 'reviews-review'));
  await step('people-person', async () => {
    await go(page, '/people');
    await page.locator('a[href*="person="]').first().waitFor({ state: 'attached' });
    const href = await page.evaluate(() => {
      const a = document.querySelector('a[href*="person="]');
      const m = a && /person=([0-9a-f-]{36})/.exec(a.getAttribute('href') ?? '');
      return m ? `/people/${m[1]}` : null;
    });
    if (!href) throw new Error('no person link');
    await go(page, href);
    await capture(page, 'people-person');
  });
  await context.close();
}

// admin: view as someone, in its own session (viewing changes the session): the dialog, then home with the view-only banner
{
  const { context, page } = await newPage();
  await step('view-as sign-in', async () => {
    await signIn(page, need('hr_admin_a'));
    await dismissOffer(page);
  }, { always: true });
  await step('view-as', async () => {
    await go(page, '/people');
    await page.locator('a[href*="person="]').first().waitFor({ state: 'attached' });
    const ids = await page.evaluate(() => [...document.querySelectorAll('a[href*="person="]')]
      .map((a) => /person=([0-9a-f-]{36})/.exec(a.getAttribute('href') ?? '')?.[1])
      .filter(Boolean));
    const button = page.getByRole('button', { name: /^View as / }).first();
    let found = false;
    for (const id of ids.slice(0, 6)) {
      await go(page, `/people/${id}`);
      if (await button.isVisible().catch(() => false)) { found = true; break; }
    }
    if (!found) throw new Error('no person to view as');
    await button.click();
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 4000 });
    await page.getByRole('textbox', { name: /^Reason/ }).fill('Checking how their home page reads');
    await capture(page, 'overlay-view-as');
    await page.getByRole('button', { name: 'Start viewing' }).click();
    await page.waitForURL((u) => u.pathname.startsWith('/home'), { timeout: 10000 });
    await settle(page);
    await dismissOffer(page);
    await capture(page, 'home-view-as');
    await page.getByRole('button', { name: /^Stop viewing/ }).click();
    await page.waitForURL((u) => u.pathname.startsWith('/people'), { timeout: 10000 });
  });
  await context.close();
}

// manager: the manager-only views
{
  const { context, page } = await newPage();
  await step('manager sign-in', async () => {
    await signIn(page, need('tech_manager'));
    await dismissOffer(page);
  }, { always: true });
  await step('goals-team-manager', async () => {
    await go(page, '/goals?view=team');
    await capture(page, 'goals-team-manager');
  });
  await step('reviews-team-manager', async () => {
    await go(page, '/reviews?tab=team');
    await capture(page, 'reviews-team-manager');
  });
  await step('check-in-record', () => detailPage(page, '/home', /^\/check-ins\/[0-9a-f-]{36}$/, 'check-in-record'));
  await step('check-in-draft', () => detailPage(page, '/tasks', /^\/check-ins\/[0-9a-f-]{36}(\/edit)?$/, 'check-in-draft', 2));
  await step('check-in-amend', async () => {
    await go(page, '/home');
    const href = await firstHref(page, /^\/check-ins\/[0-9a-f-]{36}$/);
    if (!href) throw new Error('no check-in record');
    await go(page, `${href}/amend`);
    await capture(page, 'check-in-amend');
  });
  await context.close();
}

await browser.close();

if (!only) {
  const sheets = buildFoundations(join(root, 'packages', 'ui', 'src', 'tokens.css'));
  for (const s of sheets) writeFileSync(join(foundationsDir, `${s.file}.svg`), s.svg);
  log(`foundations: ${sheets.length} sheets`);
}
log(`screens: ${screens.length}, components: ${components.size}`);
if (failures.length) {
  log(`\n${failures.length} step(s) skipped:`);
  for (const f of failures) log(`  ${f}`);
}
