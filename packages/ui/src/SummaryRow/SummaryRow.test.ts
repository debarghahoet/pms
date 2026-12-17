// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { SUMMARY_ROW_MAX, SummaryRow, type SummaryColumn } from './SummaryRow.tsx';

afterEach(cleanup);

const column = (i: number, extra: Partial<SummaryColumn> = {}): SummaryColumn => ({ id: `c${i}`, label: `Label ${i}`, value: `Value ${i}`, ...extra });
const row = (columns: readonly SummaryColumn[]) => render(h(SummaryRow, { 'aria-label': 'Goal summary', columns }));

describe('SummaryRow', () => {
  it('is a named group of label-over-value columns, on the card surface', () => {
    row([column(1), column(2)]);
    const group = screen.getByRole('group', { name: 'Goal summary' });
    expect(group.closest('[data-component="card"]')).not.toBeNull();
    expect(group.querySelector('dl')?.getAttribute('data-count')).toBe('2');
    expect([...group.querySelectorAll('dt')].map((n) => n.textContent)).toEqual(['Label 1', 'Label 2']);
    expect([...group.querySelectorAll('dd')].map((n) => n.textContent)).toEqual(['Value 1', 'Value 2']);
  });

  it('draws at most six columns', () => {
    row(Array.from({ length: 9 }, (_, i) => column(i + 1)));
    expect(SUMMARY_ROW_MAX).toBe(6);
    expect(document.querySelectorAll('dt')).toHaveLength(6);
  });

  it('holds an inline bar or a sparkline under a value, each named', () => {
    row([column(1, { bar: { value: 64, label: 'Progress' } }), column(2, { trend: { values: [1, 3, 2, 5], label: 'Progress, last 4 weeks' } }), column(3)]);
    expect(screen.getByRole('progressbar', { name: 'Progress' }).getAttribute('aria-valuenow')).toBe('64');
    expect(screen.getByRole('img', { name: /Progress, last 4 weeks/ })).toBeTruthy();
    const columns = [...document.querySelectorAll('dl > div')];
    expect(columns.map((c) => c.querySelectorAll('dd').length)).toEqual([2, 2, 1]);
  });

  it('keeps a long label and a long value on one line each, faded at the edge, with the value whole in its tooltip', async () => {
    const long = 'A value that is far too long to fit in a sixth of the row, even at the widest screen there is';
    row([column(1, { label: long, value: long })]);
    expect(screen.getAllByText(long)).toHaveLength(2);
    expect(within(screen.getByRole('group')).getAllByText(long).some((node) => node.closest('dd')?.getAttribute('title') === long)).toBe(true);
    const source = await moduleCss(new URL('./SummaryRow.module.css', import.meta.url));
    const text = /\.label,\s*\.value\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(text).toMatch(/min-inline-size:\s*0;/);
    expect(text).toMatch(/overflow:\s*hidden;/);
    expect(text).toMatch(/white-space:\s*nowrap;/);
    expect(text).toMatch(/mask-image:/);
  });

  it('in a fixed card, below 600 px, is one row in a sideways scroll area with the columns kept whole, never a second line in an inner scroll', async () => {
    const source = await moduleCss(new URL('./SummaryRow.module.css', import.meta.url));
    const phone = /@media \(width < 600px\)\s*{([\s\S]*?)\n {2}}\n/.exec(source)?.[1] ?? '';
    const list = /:global\(\[data-fixed\]\) \.list\s*{([^}]*)}/.exec(phone)?.[1] ?? '';
    expect(list).toMatch(/grid-auto-flow:\s*column;/);
    // a column is 112 wide with 20 between: in a 294 strip (a 360 phone) the third shows 30 of itself, the cue that the row scrolls sideways
    expect(list).toMatch(/grid-auto-columns:\s*calc\(var\(--space-16\) \* 2 - var\(--space-4\)\);/);
    expect(list).toMatch(/inline-size:\s*max-content;/);
    // in a 112 column a label has two lines (no cut label), both reserved so the values share a line
    const label = /:global\(\[data-fixed\]\) \.label\s*{([^}]*)}/.exec(phone)?.[1] ?? '';
    expect(label).toMatch(/white-space:\s*normal;/);
    expect(label).toMatch(/min-block-size:\s*calc\(var\(--text-xs-lh\) \* 2\);/);
    expect(label).toMatch(/mask-image:\s*none;/);
    render(h(SummaryRow, { fixed: true, 'aria-label': 'Setup', columns: [{ id: 'a', label: 'People', value: '8' }, { id: 'b', label: 'Departments', value: '3' }] }));
    expect(document.querySelector('[data-component="summary-row"] [data-component="scroll-area"][data-axis="x"] dl')).not.toBeNull();
  });

  it('below 600 px a value wraps in two reserved lines instead of fading, and only text past line two fades, at the end of line two', async () => {
    const source = await moduleCss(new URL('./SummaryRow.module.css', import.meta.url));
    const phone = /@media \(width < 600px\)\s*{([\s\S]*?)\n {2}}\n/.exec(source)?.[1] ?? '';
    const value = /\.list \.value\s*{([^}]*)}/.exec(phone)?.[1] ?? '';
    expect(value).toMatch(/white-space:\s*normal;/);
    expect(value).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(value).toMatch(/grid-template-rows:\s*calc\(var\(--text-md-lh\) \* 2\);/);
    // the fade is only for a value that runs past line two (the component says so with data-clipped), at the end of line two
    expect(/\.list \.value:not\(\[data-clipped\]\)\s*{([^}]*)}/.exec(phone)?.[1]).toMatch(/mask-image:\s*none;/);
    expect(/\.list \.value\[data-clipped\]\s*{([^}]*)}/.exec(phone)?.[1]).toMatch(/mask-position:\s*0 0, 0 var\(--text-md-lh\);/);
  });

  it('marks a value that runs past its second line as clipped, and no other', () => {
    const calls: [number, number][] = [[40, 40], [40, 60]];
    const [fits, overflows] = calls.map(([client, scroll]) => {
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => client });
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scroll });
      cleanup();
      row([column(1)]);
      return document.querySelector('dd')?.hasAttribute('data-clipped');
    });
    expect([fits, overflows]).toEqual([false, true]);
  });

  it('lays the columns out in equal shares in one row from 1024 px, three across below it and two below 600 px', async () => {
    const source = await moduleCss(new URL('./SummaryRow.module.css', import.meta.url));
    expect(/\.list\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/grid-auto-columns:\s*minmax\(0, 1fr\);/);
    expect(source).toMatch(/@media \(width < 1024px\)\s*{\s*\.list\s*{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
    expect(source).toMatch(/@media \(width < 600px\)\s*{\s*\.list\s*{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it('uses two sizes (12 label over 15 value), muted over ink', async () => {
    const source = await moduleCss(new URL('./SummaryRow.module.css', import.meta.url));
    expect([...source.matchAll(/font-size:\s*(var\(--[\w-]+\))/g)].map((m) => m[1])).toEqual(['var(--text-xs)', 'var(--text-md)']);
    const last = (selector: RegExp): string => [...source.matchAll(selector)].at(-1)?.[1] ?? ''; // the rule of its own, after the pair's
    expect(last(/\.label\s*{([^}]*)}/g)).toMatch(/color:\s*var\(--color-text-muted\);/);
    expect(last(/\.value\s*{([^}]*)}/g)).toMatch(/color:\s*var\(--color-text\);/);
  });
});
