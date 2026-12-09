// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { KpiStrip, KpiStripItem } from './KpiStrip.tsx';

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
        h(KpiStripItem, { label: 'Waiting', value: '3', helper: 'x', tone: 'waiting' }),
        h(KpiStripItem, { label: 'Plain', value: '9', helper: 'x' }),
      ),
    );
    const tones = [...document.querySelectorAll<HTMLElement>('[data-component="kpi-strip-item"]')].map((el) => el.dataset['tone']);
    expect(tones).toEqual(['positive', 'warning', 'waiting', undefined]);
    const source = await css();
    for (const [tone, token] of [['positive', 'success'], ['warning', 'warning'], ['danger', 'danger'], ['waiting', 'waiting']] as const) {
      const colour = rule(source, `.item[data-tone="${tone}"] :is(.value, .unit[data-flush])`);
      expect(colour).toMatch(new RegExp(`color:\\s*var\\(--color-${token}-text\\);`));
    }
    // nothing but those two elements takes a status colour: the label, helper and the unit "of 6" are not in any tone rule
    expect(source.match(/data-tone="[a-z]+"\][^{]*/g)?.every((sel) => /:is\(\.value, \.unit\[data-flush\]\)/.test(sel))).toBe(true);
  });
});
