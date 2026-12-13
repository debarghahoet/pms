// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KPI_STRIP_LABELS, KPI_STRIP_MAX, KpiStrip, KpiStripItem } from './KpiStrip.tsx';

afterEach(cleanup);

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./KpiStrip.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}
const rule = (source: string, selector: string): string => {
  const escaped = selector.replace(/[.()[\]="]/g, '\\$&');
  return new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
};

describe('KpiStrip', () => {
  it('is one card of figures, each a group named by its label, with the figure and its comparison together', () => {
    render(
      h(KpiStrip, null,
        h(KpiStripItem, { label: 'Average progress', value: '49', unit: '%', helper: '+5 points vs last quarter' }),
        h(KpiStripItem, { label: 'At risk', value: '2', unit: 'of 8', helper: 'No earlier quarter', tone: 'warning' }),
      ),
    );
    expect(document.querySelectorAll('[data-component="kpi-strip"]')).toHaveLength(1);
    const first = screen.getByRole('group', { name: 'Average progress' });
    expect(first.textContent).toContain('49%');
    expect(first.textContent).toContain('+5 points vs last quarter');
    expect(screen.getByRole('group', { name: 'At risk' }).dataset['tone']).toBe('warning');
  });

  it('makes the whole figure the link to its records, named for a screen reader and not drawn, described by the figure', () => {
    render(h(KpiStrip, null, h(KpiStripItem, { label: 'On track', value: '7', helper: '58%', href: '/goals?status=on_track', linkText: 'Show goals on track' })));
    const link = screen.getByRole('link', { name: 'Show goals on track' });
    expect(link.getAttribute('href')).toBe('/goals?status=on_track');
    const item = link.closest('[data-component="kpi-strip-item"]') as HTMLElement;
    expect(item.dataset['link']).toBe('');
    const described = (link.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(['On track', '7']);
    // nothing but the hidden words and the chevron: no "View ..." row of its own
    expect([...link.querySelectorAll('span')].some((span) => span.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('has no link for a figure with nothing behind it, and none while it loads', () => {
    render(
      h(KpiStrip, null,
        h(KpiStripItem, { label: 'Quiet', value: '0', helper: '' }),
        h(KpiStripItem, { label: 'Busy', value: 0, helper: '', href: '/x', loading: true }),
      ),
    );
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(document.querySelectorAll('[data-component="kpi-strip-item"][aria-busy="true"]')).toHaveLength(1); // hidden for the first 300 ms
  });

  it('keeps a loading figure\'s lines: the label, bars for the figure and the comparison, and the meter\'s room', () => {
    render(h(KpiStrip, null, h(KpiStripItem, { label: 'Progress', value: 0, helper: '', loading: true, meter: { value: 40, label: 'Progress' } })));
    const item = document.querySelector('[data-component="kpi-strip-item"]') as HTMLElement;
    expect(within(item).getAllByText('Progress')).toHaveLength(1);
    expect(item.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(2);
    expect(item.hasAttribute('data-meter')).toBe(true);
  });

  it('shows a thin meter and a small trend line when given them', () => {
    render(h(KpiStrip, null, h(KpiStripItem, { label: 'Progress', value: '60', unit: '%', helper: 'x', meter: { value: 60, label: 'Progress' }, trend: [1, 2, 3], trendLabel: 'Progress, last 3 weeks' })));
    expect(screen.getByRole('progressbar', { name: 'Progress' })).toBeTruthy();
    expect(document.querySelector('[data-component="sparkline"]')).not.toBeNull();
  });

  it.each([['positive', 'positive'], ['warning', 'warning'], ['danger', 'danger'], ['waiting', 'accent'], ['neutral', 'accent']] as const)(
    'draws its sparkline in the tile\'s status colour: a %s tile has a %s line',
    (tone, line) => {
      render(h(KpiStrip, null, h(KpiStripItem, { label: 'Progress', value: '60', helper: 'x', tone, trend: [1, 2, 3], trendLabel: 'Progress, last 3 weeks' })));
      expect(document.querySelector('[data-component="sparkline"]')?.getAttribute('data-tone')).toBe(line);
    },
  );

  describe('styles', () => {
    it('is one row of equal, separate white tiles from 1024 px, two across below it, 20 apart, each on the card\'s edge and shadow', async () => {
      const source = await css();
      const root = rule(source, '.root');
      expect(root).toMatch(/grid-auto-flow:\s*column;/);
      expect(root).toMatch(/grid-auto-columns:\s*minmax\(0, 1fr\);/);
      expect(root).toMatch(/gap:\s*var\(--space-grid\);/);
      const item = /\n\s*\.item\s*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(item).toMatch(/background-color:\s*var\(--color-bg-canvas\);/);
      expect(item).toMatch(/box-shadow:\s*var\(--shadow-1\);/);
      expect(item).toMatch(/border-radius:\s*var\(--radius-card\);/);
      expect(source).toMatch(/@media \(width < 1024px\)\s*{\s*\.root\s*{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    });

    it('has no grey track, no selected tile, no accent bar and no hover state: a tile is not a filter', async () => {
      const source = await css();
      expect(source).not.toMatch(/data-selected-item|data-variant|bg-track|accent-bar|\.bar\b/);
      expect(source).not.toMatch(/:hover|\[data-hovered\]|\[data-pressed\]/);
    });

    it('pads a figure by the card padding and sets the figure in the 36/40 medium tabular style, in a row 136 high', async () => {
      const source = await css();
      expect(/\n\s*\.item\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/padding:\s*var\(--space-card\);/);
      const figure = rule(source, '.figure');
      expect(figure).toMatch(/font-size:\s*var\(--text-4xl\);/);
      expect(figure).toMatch(/font-weight:\s*var\(--font-weight-medium\);/);
      expect(figure).toMatch(/font-variant-numeric:\s*var\(--font-numeric\);/);
    });

    it('spreads a figure\'s three rows top, middle and bottom, so every figure in a strip lines up', async () => {
      const source = await css();
      const item = /\n\s*\.item\s*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(item).toMatch(/display:\s*flex;/);
      expect(item).toMatch(/flex-direction:\s*column;/);
      expect(item).toMatch(/justify-content:\s*space-between;/);
      expect(item).toMatch(/min-block-size:\s*var\(--layout-row-kpi\);/);
      // the label row is one chip high whether it holds a trend line, little columns or nothing
      expect(rule(source, '.top')).toMatch(/min-block-size:\s*var\(--size-chip\);/);
      // the comparison row is one chip high in every figure, and always drawn (empty when a figure has none), so the bottom edge is shared
      expect(rule(source, '.helper')).toMatch(/min-block-size:\s*var\(--size-chip\);/);
    });

    it('gives the figure\'s line one fixed height and baseline, with a unit or without: the unit is set inside it and never grows it', async () => {
      const source = await css();
      // the line box is the 4xl line height whatever it holds; the unit aligns on the figure's baseline
      const line = rule(source, '.line');
      expect(line).toMatch(/block-size:\s*1lh;/);
      expect(line).toMatch(/line-height:\s*var\(--text-4xl-lh\);/);
      expect(line).toMatch(/align-items:\s*baseline;/);
      const figure = rule(source, '.figure');
      expect(figure).toMatch(/block-size:\s*1lh;/);
      expect(figure).toMatch(/align-items:\s*baseline;/);
      expect(figure).toMatch(/line-height:\s*var\(--text-4xl-lh\);/);
      for (const unit of [rule(source, '.unit'), rule(source, '.unit[data-flush]')]) expect(unit).not.toMatch(/(^|[^-])(position|transform|vertical-align)\s*:/);
      // both tiles render the same three rows: label row, figure line, comparison row
      render(
        h(KpiStrip, null,
          h(KpiStripItem, { label: 'With unit', value: '57', unit: '%', helper: 'x' }),
          h(KpiStripItem, { label: 'Plain', value: '9' }),
        ),
      );
      for (const name of ['With unit', 'Plain']) {
        const tile = screen.getByRole('group', { name });
        expect(tile.children).toHaveLength(3);
        expect(tile.querySelectorAll('[class*="line"]')).toHaveLength(1);
        expect(tile.querySelectorAll('[class*="helper"]')).toHaveLength(1);
      }
    });

    it('animates nothing, shows its chevron always, and covers the figure with its link', async () => {
      const source = await css();
      expect(source).not.toMatch(/(^|[^-])transform\s*:|animation|[^-]width\s*:/);
      expect(rule(source, '.go')).not.toMatch(/opacity|transition/);
      expect(rule(source, '.cover')).toMatch(/position:\s*absolute;\s*inset:\s*0;/);
    });
  });

  it('colours only the big value and its percent sign by its tone: the label, the "of 6", the change and the line below stay neutral', async () => {
    render(
      h(KpiStrip, null,
        h(KpiStripItem, { label: 'On track', value: '2', unit: 'of 6', helper: 'x', tone: 'positive' }),
        h(KpiStripItem, { label: 'Progress', value: '57', unit: '%', helper: 'x', tone: 'warning' }),
        h(KpiStripItem, { label: 'Waiting', value: '3', unit: 'goals', helper: 'x', tone: 'waiting' }),
        h(KpiStripItem, { label: 'Plain', value: '9', helper: 'x' }),
      ),
    );
    const tones = [...document.querySelectorAll<HTMLElement>('[data-component="kpi-strip-item"]')].map((el) => el.dataset['tone']);
    expect(tones).toEqual(['positive', 'warning', 'waiting', undefined]);
    // a word unit takes the figure's colour; "of 6" does not (O-21)
    const inked = [...document.querySelectorAll<HTMLElement>('[data-component="kpi-strip-item"]')].map((el) => [...el.querySelectorAll('[data-ink]')].map((u) => u.textContent));
    expect(inked).toEqual([[], ['%'], ['goals'], []]);
    const source = await css();
    for (const [tone, token] of [['positive', 'success'], ['warning', 'warning'], ['danger', 'danger'], ['waiting', 'waiting']] as const) {
      const colour = rule(source, `.item[data-tone="${tone}"] :is(.value, .unit[data-ink])`);
      expect(colour).toMatch(new RegExp(`color:\\s*var\\(--color-${token}-text\\);`));
    }
    // nothing but those two elements takes a status colour: the label, helper and the unit "of 6" are not in any tone rule
    expect(source.match(/data-tone="[a-z]+"\][^{]*/g)?.every((sel) => /:is\(\.value, \.unit\[data-ink\]\)/.test(sel))).toBe(true);
  });
});

const tiles = (count: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, i) => h(KpiStripItem, { key: i, label: `Figure ${i + 1}`, value: '1234567', helper: 'vs last quarter', ...extra }));

describe('KpiStrip: more than four tiles scroll sideways', () => {
  /** happy-dom lays nothing out: the scroller's box is given a width, content and position, and `scrollBy` is recorded. */
  function layout(state: { scrollLeft: number; scrollWidth: number; clientWidth: number }) {
    const by = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() => state.scrollWidth);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => state.clientWidth);
    vi.spyOn(HTMLElement.prototype, 'scrollLeft', 'get').mockImplementation(() => state.scrollLeft);
    HTMLElement.prototype.scrollBy = by as never;
    return by;
  }
  afterEach(() => vi.restoreAllMocks());

  it('is the plain row of tiles up to four, and a sideways ScrollArea with a region name for five or more', () => {
    render(h(KpiStrip, null, ...tiles(KPI_STRIP_MAX)));
    expect(document.querySelector('[data-scrolling]')).toBeNull();
    cleanup();
    render(h(KpiStrip, null, ...tiles(KPI_STRIP_MAX + 3)));
    const strip = document.querySelector('[data-component="kpi-strip"]') as HTMLElement;
    expect(strip.hasAttribute('data-scrolling')).toBe(true);
    expect(strip.getAttribute('aria-label')).toBe(KPI_STRIP_LABELS.region);
    expect(strip.querySelector('[data-component="scroll-area"]')?.getAttribute('data-axis')).toBe('x');
    expect(strip.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(7); // every tile is still there, none dropped
  });

  it('shows a next arrow while there is more beyond the end, and a previous one once scrolled; each keeps the tiles whole by moving one tile', async () => {
    const state = { scrollLeft: 0, scrollWidth: 2200, clientWidth: 1000 };
    const by = layout(state);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width: 280, height: 136, x: 0, y: 0, top: 0, left: 0, right: 280, bottom: 136, toJSON: () => ({}) }) as DOMRect);
    render(h(KpiStrip, null, ...tiles(7)));
    expect(screen.queryByRole('button', { name: KPI_STRIP_LABELS.previous })).toBeNull();
    const next = screen.getByRole('button', { name: KPI_STRIP_LABELS.next });
    act(() => fireEvent.click(next));
    expect(by).toHaveBeenCalledWith(expect.objectContaining({ left: 280 }));
    state.scrollLeft = 400;
    await act(async () => {
      fireEvent.scroll(document.querySelector('[data-component="scroll-area"] > div') as HTMLElement);
    });
    expect(screen.getByRole('button', { name: KPI_STRIP_LABELS.previous })).toBeTruthy();
    expect(screen.getByRole('button', { name: KPI_STRIP_LABELS.next })).toBeTruthy();
    state.scrollLeft = 1200; // the end: 1200 + 1000 = 2200
    await act(async () => {
      fireEvent.scroll(document.querySelector('[data-component="scroll-area"] > div') as HTMLElement);
    });
    expect(screen.queryByRole('button', { name: KPI_STRIP_LABELS.next })).toBeNull();
    act(() => fireEvent.click(screen.getByRole('button', { name: KPI_STRIP_LABELS.previous })));
    expect(by).toHaveBeenLastCalledWith(expect.objectContaining({ left: -280 }));
  });

  it('draws no arrows while every tile fits', () => {
    layout({ scrollLeft: 0, scrollWidth: 1000, clientWidth: 1000 });
    render(h(KpiStrip, null, ...tiles(5)));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('is the scroller on a phone, for any number of tiles, so a 7-digit figure never has to fit a half-width tile', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 599.98px'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    window.matchMedia = globalThis.matchMedia;
    render(h(KpiStrip, null, ...tiles(2)));
    expect(document.querySelector('[data-scrolling]')).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it('never lets a tile shrink below the minimum width token: the track\'s columns start at --layout-kpi-min and the figure stays on one line', async () => {
    const source = await css();
    expect(rule(source, '.track')).toMatch(/grid-auto-columns:\s*minmax\(var\(--layout-kpi-min\), 1fr\);/);
    expect(rule(source, '.track')).toMatch(/grid-auto-flow:\s*column;/);
    expect(rule(source, '.value')).toMatch(/white-space:\s*nowrap;/);
    expect(rule(source, '.figure')).toMatch(/overflow:\s*hidden;/);
    const tokens = await moduleTokens();
    expect(/--layout-kpi-min:\s*(\d+)px/.exec(tokens)?.[1]).toBe('280');
  });

  it('keeps the arrows in a row of their own above the tiles, covering no figure, with each one\'s room held while it is not needed', async () => {
    const source = await css();
    expect(source).not.toMatch(/\.arrow\s*{[^}]*position:\s*absolute/);
    expect(rule(source, '.arrows')).toMatch(/justify-content:\s*flex-end;/);
    expect(rule(source, '.arrowRoom')).toMatch(/min-block-size:\s*var\(--size-control-sm\);/);
    expect(source).toMatch(/@media \(width < 600px\)\s*{\s*\.arrows\s*{\s*display:\s*none;/); // a phone swipes: no row of arrows
    layout({ scrollLeft: 0, scrollWidth: 2200, clientWidth: 1000 });
    render(h(KpiStrip, null, ...tiles(7)));
    const row = document.querySelector('[class*="arrows"]') as HTMLElement;
    expect(row.children).toHaveLength(2); // the next arrow, and the room where the previous one will be
    expect(row.querySelector('[class*="arrowRoom"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(row.nextElementSibling?.getAttribute('data-component')).toBe('scroll-area');
  });
});

async function moduleTokens(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  return fs.readFile(`${root}${decodeURIComponent(new URL('../tokens.css', import.meta.url).pathname)}`, 'utf8');
}

describe('KpiStripItem: the change is coloured by meaning, and the label can carry a definition', () => {
  const chip = (): HTMLElement => document.querySelector('[data-component="delta"]') as HTMLElement;
  const item = (props: Record<string, unknown>) => render(h(KpiStrip, null, h(KpiStripItem, { label: 'Figure', value: 9, ...props })));

  it.each([
    ['a rise where up is good: green', { value: 4 }, 'up', 'positive'],
    ['a fall where up is good: red', { value: -4 }, 'up', 'danger'],
    ['a fall where down is good (overdue items): green', { value: -4 }, 'down', 'positive'],
    ['a rise where down is good: red', { value: 4 }, 'down', 'danger'],
    ['no change: neutral', { value: 0 }, 'up', 'neutral'],
    ['no judgement either way: neutral', { value: 4 }, 'none', 'neutral'],
  ] as const)('%s', (_, delta, goodDirection, tone) => {
    item({ delta: { ...delta, unit: 'pts', period: 'vs last quarter' }, goodDirection });
    expect(chip().dataset['tone']).toBe(tone);
    expect(screen.getByText('vs last quarter')).toBeTruthy();
  });

  it('takes up as the good direction when none is given', () => {
    item({ delta: { value: 3 } });
    expect(chip().dataset['tone']).toBe('positive');
  });

  it('leaves the helper in place of a delta when there is none, and keeps the line while loading', () => {
    item({ helper: 'No earlier quarter' });
    expect(chip()).toBeNull();
    expect(screen.getByText('No earlier quarter')).toBeTruthy();
  });

  it('never draws "of 0" as a unit: a count out of nothing is the count alone (a safety net; screens leave the unit out)', () => {
    render(
      h(KpiStrip, null,
        h(KpiStripItem, { label: 'Nothing to count', value: '0', unit: 'of 0', helper: 'x' }),
        h(KpiStripItem, { label: 'Something to count', value: '1', unit: 'of 4', helper: 'x' }),
      ),
    );
    const none = screen.getByRole('group', { name: 'Nothing to count' });
    expect(none.textContent).toContain('0');
    expect(none.textContent).not.toContain('of 0');
    expect(none.querySelector('[class*="unit"]')).toBeNull();
    expect(screen.getByRole('group', { name: 'Something to count' }).textContent).toContain('of 4');
  });

  it('puts an info icon after the label whose tooltip holds the definition, a button of its own above the tile\'s link', async () => {
    item({ info: 'Goals whose progress is on pace.', href: '/goals' });
    const button = screen.getByRole('button', { name: 'About Figure' });
    expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Goals whose progress is on pace.');
    expect(button.closest('[class*="labelLine"]')).not.toBeNull();
    expect(/\.info\s*{([^}]*)}/.exec(await css())?.[1]).toMatch(/z-index:\s*var\(--z-sticky\);/);
  });
  it('draws a tile in at most three text sizes (ui-standards 1.5): 12 for the label, the unit and the comparison, 20 for the percent sign, 36 for the figure', async () => {
    const source = await css();
    const sizes = new Set([...source.matchAll(/font-size:\s*var\(--(text-[\w-]+)\)/g)].map((match) => match[1]));
    expect([...sizes].sort()).toEqual(['text-4xl', 'text-xl', 'text-xs']);
    expect(rule(source, '.label')).toMatch(/font-size:\s*var\(--text-xs\);/);
    expect(rule(source, '.helper')).toMatch(/font-size:\s*var\(--text-xs\);/);
    expect(rule(source, '.unit')).toMatch(/font-size:\s*var\(--text-xs\);/);
  });
});
