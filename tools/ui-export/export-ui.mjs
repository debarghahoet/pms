// Exports the web app's screens, components and foundations as SVG for Figma, from a running staging-mode app with synthetic data.
//
//   PMS_BASE_URL=http://127.0.0.1:8871 PMS_PERSONA_CODE=<access code> npm run export:ui
//
// Environment:
//   PMS_BASE_URL       where the staging app runs (required); local runs only, there is no remote mode
//   PMS_PERSONA_CODE   the staging persona access code (required); read from the environment, never written anywhere
//   PMS_CHROME_PATH    a Chromium or headless-shell binary, if Playwright's own is not installed
//   PMS_OUT            output folder, default ui-screens
//   PMS_ONLY           only capture screens whose name matches this regular expression (foundations are skipped). A step runs when
//                      its name matches, or when the expression starts with the step's name and a dash (`goals-my-goals-drawer` runs the
//                      `goals` pass); a filtered run that captures nothing fails.
//
// The run fails loudly rather than save a wrong capture: a *-drawer capture (and the four screens that are a form in a drawer:
// check-in-draft, check-in-amend, check-in-amend-errors, feedback-respond) must hold a Drawer or Dialog group, no capture may show
// "Page not found" or another error page's words (the outcome-* screens excepted), and a screen must not be mostly blank. Each failure
// is listed at the end of the run and the exit code is 1.
//
// One browser, one page at a time. For each screen: viewport 1440 wide, reduced motion, fonts ready, network idle, animations settled;
// the staging-only nodes are taken out of the page (hiding them would keep the layout offset the staging strip gives the pill, a layout
// that exists nowhere), and a capture-only stylesheet tidies the rest; then the page is saved as a PNG and as an SVG (tools/ui-export/serialize.js).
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
const CAPTURE_CSS = '[role="dialog"]:focus-visible{outline-color:transparent!important}html{scrollbar-width:none!important;scrollbar-gutter:auto!important}::-webkit-scrollbar{display:none!important}*{caret-color:transparent!important}';

const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\d+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const log = (...a) => console.log(...a);

// Where the pointer rests while a screen is captured: on the page's top edge, clear of the sidebar's pill. The sidebar never opens on
// hover, but pointing at the pill's mark swaps it for the open-sidebar icon, so a pointer left at 0,0 would show that in the capture.
const PARK = { x: 1100, y: 2 };
async function parkPointer(page) {
  await page.mouse.move(PARK.x, PARK.y).catch(() => {});
}

// What no screen may show: an error page's words. The outcome-* screens are the one place they belong.
const ERROR_WORDS = /Page not found|We can.t reach the PMS|The PMS is paused|The PMS is temporarily unavailable|couldn.t be (loaded|refreshed)|may be out of date/i; // the route error pages, and the failed-read messages every area words as "<things> couldn't be loaded."
// A real drawer or dialog, as the app draws one: a role="dialog" also marks a menu's popover, which is not what a *-drawer capture is for.
const OVERLAY = '[data-component="drawer"], [data-component="dialog"]';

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
async function settle(page, { loading = false } = {}) {
  // a loading state is captured while its requests are held: there is no idle network and no end to the skeleton to wait for
  if (!loading) await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300); // the router keeps the old page up for 300 ms before it shows a skeleton
  if (!loading) await page.waitForFunction(() => !document.querySelector('[data-component="skeleton"], [aria-busy="true"]'), null, { timeout: 6000 }).catch(() => {});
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
    // Out of the DOM, not display:none: the shell's `.root:has([data-component="banner"][data-kind="environment"]) .pill` offset (the pill
    // starts 12 below the strip) matches a hidden banner too, so the capture would draw the pill at y 41, a layout no window has. Done after
    // the last render of the screen, on nodes that are static in staging (the banner, the persona list): React does not touch them again.
    for (const node of document.querySelectorAll('[data-staging-only]')) node.remove();
    if (document.getElementById('pms-export-capture')) return;
    const s = document.createElement('style');
    s.id = 'pms-export-capture';
    s.textContent = css;
    document.head.append(s);
  }, CAPTURE_CSS);

/** The pill sits 12 from the window's top in every capture. The staging strip is not in the page, so a pill at any other y is a layout that exists nowhere. */
const PILL_TOP = 12;
async function assertPill(page, name) {
  const found = await page.evaluate(() => {
    const pill = document.querySelector('[data-component="sidebar"][data-collapsed="true"]');
    if (!pill) return null;
    const style = getComputedStyle(pill);
    if (style.display === 'none' || style.visibility === 'hidden' || pill.getAttribute('data-phase') === 'hidden') return null;
    return { top: pill.getBoundingClientRect().top, strip: document.querySelectorAll('[data-staging-only]').length };
  });
  if (found === null) return; // no pill in this capture (the open panel, a page without the shell, a narrow window)
  if (found.strip > 0) throw new Error(`${name}: a staging-only node is still in the page`);
  if (Math.round(found.top) !== PILL_TOP) throw new Error(`${name}: the pill's top is ${found.top}, not ${PILL_TOP}: the capture shows a layout that exists nowhere`);
}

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

/**
 * What is on the page, for the checks and the trim: its words, how many runs of text there are outside the sidebar, and the lowest point
 * its content reaches: the bottom of the lowest text run, image, chart or painted box (a card), each cut at the box that clips it. What is
 * in the sidebar, in a fixed or sticky box (a drawer and dialog excepted, which are the content of their capture), or scrolled out of
 * a clipping box does not count: it is not the page's own end.
 */
const probe = (page) =>
  page.evaluate(() => {
    const own = (el) => !!el.closest('[data-component="drawer"], [data-component="dialog"]');
    /** The element's bottom in page coordinates, cut at its clipping ancestors; null when it does not count. */
    const reach = (el, rect) => {
      let bottom = rect.bottom;
      const inOverlay = own(el);
      for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
        if (p.getAttribute('data-component') === 'sidebar') return null;
        const cs = getComputedStyle(p);
        if ((cs.position === 'fixed' || cs.position === 'sticky') && !inOverlay) return null;
        if (cs.overflowY !== 'visible' && p !== document.body && p !== el) {
          const pr = p.getBoundingClientRect();
          if (rect.top >= pr.bottom - 1) return null;
          bottom = Math.min(bottom, pr.bottom);
        }
      }
      return bottom + window.scrollY;
    };
    const range = document.createRange();
    const walker = document.createTreeWalker(document.body, window.NodeFilter.SHOW_TEXT);   // the page's own global: this runs in the browser
    let lowest = 0;
    let texts = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const el = n.parentElement;
      if (!el || el.closest('[data-staging-only]')) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (!el.closest('[data-component="sidebar"]')) texts++; // the rail's labels are not the page's content
      const b = reach(el, r);
      if (b !== null) lowest = Math.max(lowest, b);
    }
    // painted boxes (a card's edge and shadow), charts and images: the end of a card is below its last line of text
    for (const el of document.querySelectorAll('main *, [data-component="drawer"] *, [data-component="dialog"] *')) {
      if (el.closest('[data-staging-only]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const painted =
        el.localName === 'svg' || el.localName === 'img' || cs.boxShadow !== 'none' || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent');
      if (!painted) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const b = reach(el, r);
      if (b !== null) lowest = Math.max(lowest, b);
    }
    return { text: document.body.innerText, texts, lowest: Math.ceil(lowest) };
  });


/**
 * The screens that are a drawer without having `-drawer` in their name: writing and amending a check-in, answering feedback and
 * asking for it are drawers over the page that offers them (the page's address carries `?write=`, `?amend=` or `?respond=`).
 * A stepped drawer is captured at its first part under its own name, and at each later part as `<name>-part-<n>`.
 */
const DRAWER_SCREENS = /-drawer$|^(check-in-draft|check-in-amend|check-in-amend-errors|feedback-respond|feedback-new)(-part-\d+)?$/;

/** A capture that is wrong is refused, not saved: the step fails and the run's summary says why. */
function refuse(name, svg, shown, height) {
  if (DRAWER_SCREENS.test(name) && !/<g id="(Drawer|Dialog)\b/.test(svg)) throw new Error(`${name} has no Drawer or Dialog group (it captured something else)`);
  if (!/^outcome-/.test(name)) {
    const hit = ERROR_WORDS.exec(shown.text);
    if (hit) throw new Error(`${name} shows an error page ("${hit[0]}")`);
  }
  if (shown.texts < 3) throw new Error(`${name} is blank: it has ${shown.texts} runs of text`);
  if (height > 1200 && shown.lowest < height * 0.5) throw new Error(`${name} is mostly blank: its content ends at ${shown.lowest} of ${height} px`);
}

// Pages are 1440 wide and as tall as their content, never shorter than a screen, and never padded past their content by more than this.
const TRIM_SLACK = 120;
const BOTTOM_ROOM = 64;

/**
 * options.viewport: capture at 1440x900 exactly, as a person sees the page, without growing the window to the page's height.
 * options.keepPointer: leave the pointer where it is (a chart's tooltip is a hover).
 */
async function capture(page, name, options = {}) {
  if (only && !only.test(name)) return false;
  await headroom();
  await settle(page, options);
  if (await page.getByText("We can't reach the PMS right now").count()) throw new Error(`${name} shows the error page (rate limit or a slow server)`);
  await captureCss(page);
  try {
    if (!options.keepPointer) await parkPointer(page);
    if (options.viewport) {
      await page.setViewportSize(VIEWPORT);
    } else {
      for (let i = 0; i < 2; i++) {
        const h = Math.min(await neededHeight(page), MAX_HEIGHT);
        const cur = page.viewportSize()?.height ?? VIEWPORT.height;
        if (h === cur) break;
        await page.setViewportSize({ width: VIEWPORT.width, height: h });
        await page.waitForTimeout(250);
        await settle(page, options);
      }
      // a card that scrolls inside a fixed box asks for more window than the page can use: cut the empty tail
      const grown = page.viewportSize()?.height ?? VIEWPORT.height;
      if (grown > VIEWPORT.height) {
        const end = (await probe(page)).lowest + BOTTOM_ROOM;
        if (grown - end > TRIM_SLACK) {
          await page.setViewportSize({ width: VIEWPORT.width, height: Math.max(VIEWPORT.height, end) });
          await page.waitForTimeout(250);
          await settle(page, options);
        }
      }
    }
    if (!options.keepPointer) await parkPointer(page);
    const height = page.viewportSize()?.height ?? VIEWPORT.height;
    const shown = await probe(page);
    const svg = await page.evaluate(
      (title) => window.pmsUiExport.serialize(document.documentElement, { name: title, bounds: { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } }),
      name,
    );
    refuse(name, svg, shown, height);
    await assertPill(page, name);
    await page.screenshot({ path: join(pngDir, `${name}.png`) });
    writeFileSync(join(screensDir, `${name}.svg`), svg);
    screens.push(name);
    await harvest(page);
  } finally {
    await page.setViewportSize(VIEWPORT);
  }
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

/** A part of the page that has no component of its own in the DOM (a region in its loading state), saved as a component under the name given. */
async function saveRegion(page, file, selector, name) {
  const svg = await page.evaluate(
    ([sel, title]) => {
      const el = document.querySelector(sel);
      return el ? window.pmsUiExport.serialize(el, { name: title }) : null;
    },
    [selector, name],
  );
  if (!svg) throw new Error(`${name}: nothing on the page matches ${selector}`);
  components.set(file, file);
  writeFileSync(join(componentsDir, `${file}.svg`), svg);
}

/** Whether a filtered run (PMS_ONLY) reaches any of these screens; an unfiltered run reaches them all. */
const wants = (...names) => !only || names.some((n) => only.test(n));

let activePage = null;
/**
 * A named part of the run. With PMS_ONLY set, a step runs when the expression matches its name, or the name of a screen it makes
 * (`names`), or, for a step that makes every screen of an area (`within`), when the expression mentions the area and a dash. `always`
 * parts, such as sign-in, run regardless.
 */
async function step(name, fn, { always = false, names = [], within = false } = {}) {
  if (only && !always && !only.test(name) && !names.some((n) => only.test(n)) && !(within && only.source.includes(`${name}-`))) return;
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
  if (only && !only.test(name)) return;
  const link = page.locator(DRAWER_LINKS).first();
  if (!(await link.count())) return; // a tab with no row that opens a drawer has no drawer to capture
  const href = await link.getAttribute('href');
  if (!href) return;
  // the drawer itself: a role="dialog" alone also marks the person menu's popover, which a press on the rail opens
  const drawer = page.locator(OVERLAY).first();
  // the pointer rests clear of the icon rail first: a rail open under it covers the links at the page's start, and a press there
  // lands on the rail's own controls (the Goals export once opened the person menu this way, and captured that, not a drawer)
  await parkPointer(page);
  // a plain mouse press where the link is (rows rise in on load, so a checked click can wait a long time on a busy machine)
  await link.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const box = await link.boundingBox();
  if (box) await page.mouse.click(box.x + Math.min(box.width / 2, 24), box.y + box.height / 2);
  const opened = await drawer.waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
  if (!opened) {
    await closeOverlay(page);                               // whatever the press opened instead
    await go(page, href);                                   // drawers live in the address
    await drawer.waitFor({ state: 'visible', timeout: 8000 });
  }
  await capture(page, name);
  await closeOverlay(page);
}
/**
 * Opens the page's main "new / add / schedule" action when it opens a dialog or drawer. The page header's action comes first:
 * a row's own action further down (Targets' "Add entry") is not the page's "new" screen.
 */
async function actionDialog(page, name, { stepped = false } = {}) {
  const words = /^\s*(new|add|schedule|ask|create|invite|give)\b/i;
  const inHeader = page.locator('main header[data-component="page-header"] :is(button, a)').filter({ hasText: words }).first();
  const btn = (await inHeader.count()) ? inHeader : page.locator('main button, main a').filter({ hasText: words }).first();
  if (!(await btn.count())) return;
  await parkPointer(page);
  await btn.click({ timeout: 10000 });
  await page.locator(OVERLAY).first().waitFor({ state: 'visible', timeout: 8000 });
  await capture(page, name);
  if (stepped) await stepThrough(page, name);
  await closeOverlay(page);
}

/** A list page: its default view, each tab, then a drawer and an action dialog from the first view. */
async function areaPass(page, area, path) {
  await go(page, path);
  const tabs = await page.locator('main [role="tab"]').allTextContents();
  const labels = tabs.map((t) => slug(t));
  const active = await page.locator('main [role="tab"][aria-selected="true"]').first().textContent().catch(() => null);
  await step(`${area}-${active ? slug(active) : 'default'}`, () => capture(page, `${area}-${active ? slug(active) : 'default'}`));
  await step(`${area}-${active ? slug(active) : 'default'}-drawer`, () => drawerFromFirstLink(page, `${area}-${active ? slug(active) : 'default'}-drawer`));
  // New feedback request is the one new-drawer here that is stepped without checking a part on Next: its later parts are captured too
  await step(`${area}-new`, () => actionDialog(page, `${area}-new`, { stepped: area === 'feedback' }), { names: area === 'feedback' ? ['feedback-new-part-2'] : [] });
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
    }, { names: [`${name}-drawer`] });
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

/** Every distinct link on the current page whose address matches, as paths. */
const allHrefs = (page, pattern) =>
  page.evaluate((src) => {
    const re = new RegExp(src);
    return [...new Set([...document.querySelectorAll('a[href]')].map((x) => x.getAttribute('href') ?? '').filter((h) => re.test(h)))];
  }, pattern.source);

/**
 * Waits for the drawer an address opened, and for what it holds to have arrived: its loading bars gone and its form (or its message) in.
 * A capture of the drawer while it still shows its skeleton is not the screen.
 */
async function drawerOpen(page) {
  await page.locator(OVERLAY).first().waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('[data-part="drawer-pending"]').first().waitFor({ state: 'detached', timeout: 15_000 });
  await settle(page);
}

/**
 * A stepped drawer (Write a check-in, Amend a check-in, New feedback request, a long response): captured at its first part by the caller;
 * this presses Next and captures each later part as `<name>-part-<n>`. Next only moves on (the submit is on the last part and is never
 * pressed here), and a drawer that is not stepped has no Next, so it adds nothing.
 */
async function stepThrough(page, name) {
  const next = page.locator(OVERLAY).first().getByRole('button', { name: 'Next', exact: true });
  for (let n = 2; n <= 8 && (await next.count()); n++) {
    await parkPointer(page);
    await next.click();
    await page.waitForFunction((k) => new RegExp(`^Part ${k} of`).test(document.querySelector('[data-component="form-steps"] [data-part="position"]')?.textContent ?? ''), n, { timeout: 8000 });
    await capture(page, `${name}-part-${n}`);
  }
}

/** A page whose address, taken from a link on `from`, opens a drawer over it (`?write=`, `?respond=`): captured with the drawer open. */
async function drawerPage(page, from, patterns, name) {
  await go(page, from);
  await page.waitForFunction((srcs) => [...document.querySelectorAll('a[href]')].some((a) => srcs.some((src) => new RegExp(src).test(a.getAttribute('href') ?? ''))), patterns.map((p) => p.source), { timeout: 10_000 }).catch(() => {});
  let href = null;
  for (const pattern of patterns) href ??= await firstHref(page, pattern);
  if (!href) throw new Error(`no link matching ${patterns.join(' or ')} on ${from}`);
  await go(page, href);
  await drawerOpen(page);
  await capture(page, name);
  await stepThrough(page, name);
}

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
    // at the 1440x900 a person has: the step's spotlight is placed for that window, so growing the window to the page's height
    // would leave it spanning boxes the page lays out differently
    await capture(page, 'overlay-tour-step', { viewport: true });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await closeOverlay(page);
  }, { names: ['overlay-tour-step'] });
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
    // a person presses the avatar at the pill's foot, and the menu opens beside the pill
    await page.locator('[data-tour="shell.person"]').click();
    await page.locator('[role="menu"]').first().waitFor({ state: 'visible' });
    await capture(page, 'overlay-menu-person', { keepPointer: true });
    await parkPointer(page);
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

/** The area chart's tooltip, on Goals: it needs a person whose goals have a progress series (an admin with no goals of their own has none). */
async function chartTooltip(page) {
  // the area chart's tooltip, open at the middle of the line, with the pointer left where it is
  await go(page, '/goals');
  await page.setViewportSize(VIEWPORT);
  const chart = page.locator('main [data-component="area-chart"]').first();
  await chart.scrollIntoViewIfNeeded({ timeout: 10000 });
  const box = await chart.boundingBox();
  if (!box) throw new Error('no area chart on Goals');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 });
  await page.locator('[data-component="chart-tooltip"]').first().waitFor({ state: 'visible', timeout: 8000 });
  await capture(page, 'overlay-chart-tooltip', { viewport: true, keepPointer: true });
  await parkPointer(page);
}

/** The page while its data is on the way: a signed-in person goes from Home to Goals with the API held, and the capture is the skeleton. */
async function loadingState(page) {
  await step('goals-loading', async () => {
    await go(page, '/home');
    let release = () => {};
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const hold = async (route) => {
      await gate;
      await route.continue().catch(() => {});
    };
    await page.route('**/api/**', hold);
    try {
      await page.locator('nav a[href="/goals"]').first().click();
      await page.locator('[data-component="skeleton-bar"]').first().waitFor({ state: 'visible', timeout: 10_000 });
      await page.waitForTimeout(500);
      await capture(page, 'goals-loading', { loading: true });
      if (!only || only.test('goals-loading')) {
        await captureCss(page);
        await saveRegion(page, 'skeleton', '[aria-busy="true"][data-skeleton="shown"]', 'Skeleton');
      }
    } finally {
      release();
      await page.unroute('**/api/**', hold);
    }
    await settle(page);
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
  const employee = name === 'home-employee';
  const manager = name === 'home-manager';
  const mine = employee ? [name, 'overlay-tour-offer', 'overlay-tour-step', 'goals-employee', 'reviews-employee'] : manager ? [name, 'reviews-review'] : [name];
  if (!wants(...mine)) continue;
  const { context, page } = await newPage();
  await step(`${name} sign-in`, () => signIn(page, need(key)), { always: true });
  if (employee) await tourOverlay(page);
  await step(name, async () => {
    await dismissOffer(page);
    await go(page, '/home');
    await capture(page, name);
  });
  if (employee) {
    await step('goals-employee', async () => {
      await go(page, '/goals');
      await capture(page, 'goals-employee');
    });
    await step('reviews-employee', async () => {
      await go(page, '/reviews');
      await capture(page, 'reviews-employee');
    });
  }
  // one review opened from the manager's team tab: in calibration the admin has no review of their own to open
  if (manager) await step('reviews-review', () => detailPage(page, '/reviews?tab=team', /^\/reviews\/[0-9a-f-]{36}$/, 'reviews-review'));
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
    ['one-on-ones', '/one-on-ones'],
    ['feedback', '/feedback'],
    ['reviews', '/reviews'],
    ['insights', '/insights'],
    ['people', '/people'],
  ]) {
    await step(area, () => areaPass(page, area, path), { within: true });
  }
  await step('tasks', async () => {
    await go(page, '/tasks');
    await capture(page, 'tasks-default');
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
  // answering is a drawer over To give: the row's Answer link carries `?respond=`
  await step('feedback-respond', () => drawerPage(page, '/feedback?tab=give', [/^\/feedback\?tab=give&respond=[0-9a-f-]{36}$/], 'feedback-respond'), { names: ['feedback-respond-part-2', 'feedback-respond-part-3', 'feedback-respond-part-4'] });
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
if (wants('overlay-view-as', 'home-view-as')) {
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
  }, { names: ['overlay-view-as', 'home-view-as'] });
  await context.close();
}

// manager: the manager-only views
const records = [];
{
  const { context, page } = await newPage();
  await step('manager sign-in', async () => {
    await signIn(page, need('tech_manager'));
    await dismissOffer(page);
  }, { always: true });
  // Goals and Targets are captured as the manager: the demo's admin has no goals or targets of their own, so their rows, drawers and
  // chart would be empty states (a manager's My goals, My targets and Team tabs hold the rows)
  for (const [area, path] of [
    ['goals', '/goals'],
    ['targets', '/targets'],
  ]) {
    await step(area, () => areaPass(page, area, path), { within: true });
  }
  await step('overlay-chart-tooltip', () => chartTooltip(page));
  await step('goals-team-manager', async () => {
    await go(page, '/goals?view=team');
    await capture(page, 'goals-team-manager');
  });
  // the Team targets view is a manager's: the same page as My targets, with the team's rows, and its drawer
  await step('targets-team', async () => {
    await go(page, '/targets?view=team');
    await capture(page, 'targets-team');
  });
  await step('targets-team-drawer', async () => {
    await go(page, '/targets?view=team');
    await drawerFromFirstLink(page, 'targets-team-drawer');
  });
  await step('reviews-team-manager', async () => {
    await go(page, '/reviews?tab=team');
    await capture(page, 'reviews-team-manager');
  });
  // My team: the team's dashboard, a person's summary in its drawer (the first row; `?person=`), and that person's page (`/team/<id>`)
  await step('team', async () => {
    await go(page, '/team');
    await capture(page, 'team');
  });
  await step('team-person-drawer', async () => {
    await go(page, '/team');
    await page.locator('main a[href*="person="]').first().waitFor({ state: 'attached', timeout: 10_000 });
    await drawerFromFirstLink(page, 'team-person-drawer');
  });
  await step('team-person', async () => {
    await go(page, '/team');
    await page.locator('main a[href*="person="]').first().waitFor({ state: 'attached', timeout: 10_000 });
    const href = await page.evaluate(() => {
      const a = document.querySelector('main a[href*="person="]');
      const m = a && /person=([0-9a-f-]{36})/.exec(a.getAttribute('href') ?? '');
      return m ? `/team/${m[1]}` : null;
    });
    if (!href) throw new Error('no person link on /team');
    await go(page, href);
    await capture(page, 'team-person');
  });
  await step('check-in-record', () => detailPage(page, '/home', /^\/check-ins\/[0-9a-f-]{36}$/, 'check-in-record'));
  // writing is a drawer over My tasks: a draft's row opens `?write=` at once; a check-in not begun starts at its old address, which goes there.
  // A draft is preferred, since opening one writes nothing.
  await step('check-in-draft', () => drawerPage(page, '/tasks', [/^\/tasks\?write=[0-9a-f-]{36}$/, /^\/check-ins\/[0-9a-f-]{36}\/edit$/], 'check-in-draft'), { names: ['check-in-draft-part-2', 'check-in-draft-part-3'] });
  // the check-ins the manager can open, for the author's session below to look for one it wrote
  await step('check-in-candidates', async () => {
    await go(page, '/home');
    records.push(...(await allHrefs(page, /^\/check-ins\/[0-9a-f-]{36}$/)));
  }, { always: true });
  await context.close();
}

// author: the person who wrote a shared check-in is the one who can amend it, so Amend is captured in their session. The manager's own
// check-ins are written by others, so the record to amend is found among the ones this person can open and that offer Amend.
if (wants('check-in-amend', 'check-in-amend-errors', 'check-in-amend-part-2', 'check-in-amend-part-3', 'check-in-amend-part-4')) {
  const { context, page } = await newPage();
  await step('author sign-in', async () => {
    await signIn(page, need('tech_head'));
    await dismissOffer(page);
  }, { always: true });
  await step('check-in-amend', async () => {
    const candidates = new Set(records);
    for (const from of ['/home', '/tasks']) {
      await go(page, from);
      for (const h of await allHrefs(page, /^\/check-ins\/[0-9a-f-]{36}$/)) candidates.add(h);
    }
    let amend = null;
    for (const href of candidates) {
      await go(page, href);
      const link = page.locator('a[href*="amend="]').first();
      if (await link.count()) {
        amend = await link.getAttribute('href');
        break;
      }
    }
    if (!amend) throw new Error(`no shared check-in that this person wrote can be amended (${candidates.size} records tried)`);
    await go(page, amend); // the record, with the amend drawer open over it
    await drawerOpen(page);
    await capture(page, 'check-in-amend');
    await stepThrough(page, 'check-in-amend'); // the parts after the first: the amend form's fields, then the reason
    await step('check-in-amend-errors', async () => {
      // the last step asks for a reason: submitting without one fails, and the form's error summary is what the person sees.
      // The reason is empty on arrival, so nothing is written.
      const next = page.getByRole('button', { name: 'Next', exact: true });
      for (let i = 0; i < 6 && (await next.count()); i++) await next.click();
      // only the reason group counts: the form carries the check-in's own answers, some of them radios, already chosen
      const reason = page.getByRole('radiogroup', { name: 'Why are you changing it?' });
      if (await reason.locator('input[type="radio"]:checked').count()) throw new Error('the amend form already has a reason, so submitting would write');
      await page.getByRole('button', { name: /^Submit amendment/ }).click();
      await page.locator('[data-component="error-summary"]').first().waitFor({ state: 'visible', timeout: 8000 });
      await capture(page, 'check-in-amend-errors');
    });
  }, { names: ['check-in-amend-errors', 'check-in-amend-part-2', 'check-in-amend-part-3', 'check-in-amend-part-4'] });
  await context.close();
}

// loading: the skeleton, as a person sees it between a click and the data
if (wants('goals-loading')) {
  const { context, page } = await newPage();
  await step('loading sign-in', async () => {
    await signIn(page, need('hr_admin_a'));
    await dismissOffer(page);
  }, { always: true });
  await loadingState(page);
  await context.close();
}

await browser.close();

if (!only) {
  const sheets = buildFoundations(join(root, 'packages', 'ui', 'src', 'tokens.css'));
  for (const s of sheets) writeFileSync(join(foundationsDir, `${s.file}.svg`), s.svg);
  log(`foundations: ${sheets.length} sheets`);
}
if (only && screens.length === 0) failures.push(`PMS_ONLY=${only.source}: no step captured a screen (the expression matches no screen, or the step that makes it was not reached)`);
log(`screens: ${screens.length}, components: ${components.size}, failures: ${failures.length}`);
if (only) log(`captured: ${screens.join(', ')}`);
if (failures.length) {
  log(`\n${failures.length} failure(s):`);
  for (const f of failures) log(`  ${f}`);
  process.exitCode = 1;
}
