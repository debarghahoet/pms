// Layout test for ui-standards 3.7b and checklist O-14: the open sidebar, with the Admin group expanded, and the closed pill fit without scrolling
// at 1440x800 and taller. No layout engine runs here, so the height is added up from the very values the stylesheets use: each
// number below is read from a rule of AppShell.module.css, RoleNav.module.css or tokens.css, so a changed token or rule moves the
// sum. The browser check (the nav's scrollHeight against its clientHeight at 800) is in the lane's screenshots.
import { describe, expect, it } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';

const shellCss = (): Promise<string> => moduleCss(new URL('./AppShell.module.css', import.meta.url));
const navCss = (): Promise<string> => moduleCss(new URL('../RoleNav/RoleNav.module.css', import.meta.url));
const tokenCss = (): Promise<string> => moduleCss(new URL('../tokens.css', import.meta.url));

/** The first definition of each token (the desktop value; the touch overrides come later in the file), resolved to px. */
function tokenTable(source: string): (name: string) => number {
  const raw = new Map<string, string>();
  for (const [, name, value] of source.matchAll(/(--[\w-]+):\s*([^;]+);/g)) if (!raw.has(name!)) raw.set(name!, value!.trim());
  const resolve = (name: string): number => {
    const value = raw.get(name);
    if (value === undefined) throw new Error(`no token ${name}`);
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (ref) return resolve(ref[1]!);
    const px = /^(-?[\d.]+)px$/.exec(value);
    if (px) return Number(px[1]);
    throw new Error(`${name} is not a px value: ${value}`);
  };
  return resolve;
}

/** The px a rule's declaration resolves to: `prop: var(--token)` (or its first value, for a shorthand). */
function declared(source: string, selector: string, prop: string, token: (name: string) => number): number {
  const escaped = selector.replace(/[.():[\]"=*>]/g, '\\$&');
  const body = new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
  const value = new RegExp(`(?:^|[;\\s])${prop}:\\s*var\\((--[\\w-]+)\\)`).exec(body)?.[1];
  if (value === undefined) throw new Error(`${selector} has no ${prop}: var(--token)`);
  return token(value);
}

const VIEWPORT = 800;

describe('the open sidebar fits 800 high, with the Admin group expanded (ui-standards 3.7b)', async () => {
  const [shell, nav, tokens] = await Promise.all([shellCss(), navCss(), tokenCss()]);
  const token = tokenTable(tokens);
  const own = (selector: string, prop: string): number => declared(shell, selector, prop, token);
  const navOwn = (selector: string, prop: string): number => declared(nav, selector, prop, token);

  const bodyPadding = own('.body', 'padding-block');
  const bodyGap = own('.body', 'gap');
  const brandRow = own('.brandRow', 'min-block-size');
  const heading = navOwn('.heading', 'min-block-size');
  const groupGap = navOwn('.groups', 'gap');
  const itemGap = navOwn('.items', 'gap');
  const headingGap = navOwn('.group', 'gap');
  const item = navOwn('.link', 'min-block-size');
  const nested = navOwn('.link[data-nested="true"]', 'min-block-size');
  const nestedGap = navOwn('.sub', 'gap');
  const menuGap = navOwn('.menu', 'gap');
  // the person block (routing/personMenu.module.css .block): padding-block 8 twice around a 20 name line and a 16 role line
  const person = 2 * token('--space-2') + token('--text-ui-lh') + token('--text-xs-lh');

  const items = (count: number): number => count * item + (count - 1) * itemGap;
  const group = (body: number): number => heading + headingGap + body;
  const adminOpen = item + menuGap + (5 * nested + 4 * nestedGap); // Admin, then People, Departments, Review cycles, Calibration, Grade scale
  const navHeight = (performanceItems: number): number => group(items(performanceItems)) + group(items(1)) + group(adminOpen) + 2 * groupGap;
  const sidebarHeight = (performanceItems: number): number => 2 * bodyPadding + brandRow + bodyGap + navHeight(performanceItems) + bodyGap + person;

  it('adds up to what the browser measures: an admin\'s navigation is 616 high with Admin open (608 with its nested links 2 apart, 628 before its links were 32)', () => {
    expect(navHeight(6)).toBe(616);
  });

  it('fits an admin\'s six items, with room to spare', () => {
    expect(sidebarHeight(6)).toBeLessThanOrEqual(VIEWPORT);
  });

  it('still fits with a seventh item (Tasks, for someone with check-in work)', () => {
    expect(sidebarHeight(7)).toBeLessThanOrEqual(VIEWPORT);
  });

  it('keeps the foot to the person block alone: no rule, no padding of its own', () => {
    const footer = /\.footer\s*{([^}]*)}/.exec(shell)?.[1] ?? '';
    expect(footer).not.toMatch(/border|padding/);
  });

  it('keeps the brand row one item high, with the close button beside the mark', () => {
    expect(brandRow).toBe(item);
    expect(token('--size-control-md')).toBeLessThanOrEqual(brandRow); // the 36 close button fits the 40 row
  });
});

describe('the closed pill fits 800 high with nothing scrolling, and stops 12 above the bottom edge on a shorter window (ui-standards 3.7b, 3.7d)', async () => {
  const [shell, nav, tokens] = await Promise.all([shellCss(), navCss(), tokenCss()]);
  const token = tokenTable(tokens);
  const own = (selector: string, prop: string): number => declared(shell, selector, prop, token);

  const button = token('--size-control-lg');                                   // the round buttons: 40
  const inset = token('--space-2');                                           // 8 from the pill's outer edge, border included
  const gap = own('.pill', 'gap');
  const itemGap = declared(nav, '.items', 'gap', token);
  const hairline = token('--space-3');                                        // a group's heading in the pill: 12, with the line in the middle
  const foot = inset + token('--size-border') + button;                       // 8, the divider, the 40 avatar button
  // the largest menu: Performance (8 items for a manager with check-in work), Insights (1), Organisation (Admin, a flyout: 1)
  const nav10 = 10 * button + 7 * itemGap + 2 * hairline;                     // no heading above the first group
  const pillHeight = 2 * inset + button + gap + nav10 + gap + foot;

  it('adds up to what the browser measures: 573 high for a manager (16 + 40 + 8 + 452 + 8 + 49)', () => {
    expect(nav10).toBe(452);
    expect(pillHeight).toBe(573);
  });

  it('leaves room: 12 above the top, the pill, and 12 below it, with 800 high', () => {
    expect(token('--space-3') + pillHeight + token('--space-3')).toBeLessThanOrEqual(VIEWPORT);
    expect(/max-block-size:\s*calc\(100svh - var\(--space-6\)\)/.test(shell)).toBe(true);   // 12 + 12 = 24 less than the window
  });
});
