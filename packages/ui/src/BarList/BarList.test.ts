// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { BAR_LIST_MAX, BarList, type BarListRow } from './BarList.tsx';

afterEach(cleanup);

const rows = (count: number, label = (i: number) => `Department ${i + 1}`): BarListRow[] =>
  Array.from({ length: count }, (_, i) => ({ id: `d${i}`, label: label(i), value: (count - i) * 10 }));
const list = (props: Record<string, unknown> = {}, n = 3) => render(h(BarList, { 'aria-label': 'Goals by department', rows: rows(n), ...props }));

describe('BarList', () => {
  it('is a labelled list of rows, each a label, a bar and a right-aligned number', () => {
    list();
    const items = within(screen.getByRole('list', { name: 'Goals by department' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Department 130', 'Department 220', 'Department 310']);
    for (const item of items) expect(item.querySelector('[aria-hidden="true"]')).not.toBeNull(); // the bar is decoration: the number says it
  });

  it('draws the bars against the largest value, with the first at the full track', () => {
    list();
    const shares = [...document.querySelectorAll<HTMLElement>('[data-component="bar-list"] li span[style]')].map((el) => el.style.getPropertyValue('--share'));
    expect(shares).toEqual(['1', '0.6666666666666666', '0.3333333333333333']);
  });

  it('shows at most five rows, and "View all" only when there are more', () => {
    const viewAll = vi.fn();
    list({ viewAll: { label: 'View all', onPress: viewAll } }, BAR_LIST_MAX);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'View all' })).toBeNull();
    cleanup();
    list({ viewAll: { label: 'View all', onPress: viewAll } }, 12);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'View all' })));
    expect(viewAll).toHaveBeenCalledTimes(1);
  });

  it('formats the number, by default as whole numbers for en-IN', () => {
    render(h(BarList, { 'aria-label': 'Goals', rows: [{ id: 'a', label: 'A', value: 1234567 }] }));
    expect(screen.getByText('12,34,567')).toBeTruthy();
    cleanup();
    render(h(BarList, { 'aria-label': 'Goals', rows: [{ id: 'a', label: 'A', value: 5 }], format: (v: number) => `${v} goals` }));
    expect(screen.getByText('5 goals')).toBeTruthy();
  });

  it('draws an empty bar for zero, and nothing for a list of none', () => {
    render(h(BarList, { 'aria-label': 'Goals', rows: [{ id: 'a', label: 'A', value: 0 }, { id: 'b', label: 'B', value: 0 }] }));
    expect([...document.querySelectorAll<HTMLElement>('li span[style]')].map((el) => el.style.getPropertyValue('--share'))).toEqual(['0', '0']);
    cleanup();
    render(h(BarList, { 'aria-label': 'Goals', rows: [] }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('keeps a long label on one line, faded at its edge, whole in its tooltip and the page, with the same three columns in every row', async () => {
    const long = 'Department of customer success, partnerships and field operations for the western region';
    list({ rows: rows(5, () => long) });
    const label = screen.getAllByText(long)[0] as HTMLElement;
    expect(label.getAttribute('title')).toBe(long);
    const source = await moduleCss(new URL('./BarList.module.css', import.meta.url));
    const label$ = /\.label\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(label$).toMatch(/min-inline-size:\s*0;/);
    expect(label$).toMatch(/overflow:\s*hidden;/);
    expect(label$).toMatch(/white-space:\s*nowrap;/);
    expect(label$).toMatch(/mask-image:/);
    const row$ = /\.row\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(row$).toMatch(/grid-template-columns:\s*minmax\(0, 2fr\) minmax\(0, 3fr\) calc\(var\(--space-12\) \+ var\(--space-6\)\);/); // 72 for 7 digits
    expect(row$).toMatch(/min-block-size:\s*var\(--size-row-regular\);/); // a list row is 44 high
    expect(row$).toMatch(/box-sizing:\s*border-box;/); // so padding never makes it taller
  });

  it('on a phone puts the label whole on its own line above its bar and number, never cut', async () => {
    const source = await moduleCss(new URL('./BarList.module.css', import.meta.url));
    const phone = /@media \(width < 600px\)\s*{([\s\S]*?)\n {2}}\n/.exec(source)?.[1] ?? '';
    const label = /\.label\s*{([^}]*)}/.exec(phone)?.[1] ?? '';
    expect(label).toMatch(/grid-column:\s*1 \/ -1;/);
    expect(label).toMatch(/white-space:\s*normal;/);
    expect(label).toMatch(/mask-image:\s*none;/);
    expect(/\.row\s*{([^}]*)}/.exec(phone)?.[1]).toMatch(/min-block-size:\s*var\(--size-row-list\);/); // two lines: a 56 high list row, with no padding that would make it 60
    expect(/\.row\s*{([^}]*)}/.exec(phone)?.[1]).not.toMatch(/padding/);
    expect(/\.track\s*{([^}]*)}/.exec(phone)?.[1]).toMatch(/grid-row:\s*2;/);
    expect(/\.value\s*{([^}]*)}/.exec(phone)?.[1]).toMatch(/grid-row:\s*2;/);
  });

  it('draws a state row\'s bar in its family\'s colour, and a plain row in the accent', async () => {
    render(h(BarList, { 'aria-label': 'Goals by status', rows: [{ id: 'a', label: 'On track', value: 3, family: 'good' }, { id: 'b', label: 'At risk', value: 2, family: 'attention' }, { id: 'c', label: 'Off track', value: 1, family: 'problem' }, { id: 'd', label: 'Other', value: 1 }] }));
    expect([...document.querySelectorAll('li')].map((li) => li.getAttribute('data-family'))).toEqual(['good', 'attention', 'problem', null]);
    const source = await moduleCss(new URL('./BarList.module.css', import.meta.url));
    for (const family of ['idle', 'progress', 'waiting', 'good', 'attention', 'problem']) expect(source).toContain(`.row[data-family="${family}"] .fill`);
    expect(/\.fill\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/background-color:\s*var\(--color-data-bar\);/);
  });

  it('uses one weight and one size in a row, and no hover or border between rows', async () => {
    const source = await moduleCss(new URL('./BarList.module.css', import.meta.url));
    expect(source).not.toMatch(/:hover|\[data-hovered\]|border-block|border-bottom|font-weight-medium/);
    const sizes = new Set([...source.matchAll(/font-size:\s*(var\(--[\w-]+\))/g)].map((m) => m[1]));
    expect([...sizes]).toEqual(['var(--text-ui)']);
  });
});
