// @vitest-environment happy-dom
// The kit's stress test (ui-standards, "Scale: design for any number"): the components that hold long text or many numbers, given 500 rows,
// 60-character cells, seven-digit values and long titles, still keep every box they are given. happy-dom lays nothing out, so each case checks
// what decides the box: the markup (every row and every word is there, the whole text is in the page) and the stylesheet's guard on each
// element that holds the long text (one line that fades, or wrapping that never truncates, always with `min-inline-size: 0`). The browser
// measurement of the same cases, at 1440 and 360 wide, is the gallery in areas/_kit (its overflow audit is in the lane's screenshots).
import '../src/testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { BarList } from './BarList/BarList.tsx';
import { Card } from './Card/Card.tsx';
import { DataTable, type DataTableColumn } from './DataTable/DataTable.tsx';
import { FilterSelect } from './FilterSelect/FilterSelect.tsx';
import { KpiStrip, KpiStripItem } from './KpiStrip/KpiStrip.tsx';
import { SummaryRow } from './SummaryRow/SummaryRow.tsx';
import { moduleCss } from './testing/moduleCss.ts';

afterEach(cleanup);

const SIXTY = 'Sixty characters in one cell, to see where the cell ends....'; // 60
const LONG_TITLE = 'Average progress of every goal owned by anyone in the customer success, partnerships and field operations teams this quarter';
/** The declarations of the rule whose selector is exactly this one (the first, or with `which: 'last'` the last): one that is not a longer selector's tail. */
const last = (source: string, selector: string, which: 'first' | 'last' = 'last'): string => {
  const escaped = selector.replace(/[.():[\]"=*>]/g, '\\$&');
  const all = [...source.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*{([^}]*)}`, 'g'))];
  return (which === 'first' ? all[0] : all.at(-1))?.[1] ?? '';
};

describe('stress: DataTable with 500 rows of 60-character cells', () => {
  interface Row {
    id: string;
    name: string;
    owner: string;
    count: string;
  }
  const rows: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: `r${i}`, name: `${SIXTY}`, owner: `${SIXTY}`, count: String(1000000 + i) }));
  const columns: DataTableColumn<Row>[] = [
    { id: 'name', header: 'Goal', cell: (r) => r.name },
    { id: 'owner', header: 'Owner', cell: (r) => r.owner },
    { id: 'count', header: 'Goals owned by people in this department this quarter', cell: (r) => r.count, align: 'end', width: '20%' },
  ];

  it('draws every row with its whole text, in a fixed-layout table that truncates to one line a cell', async () => {
    expect(SIXTY).toHaveLength(60);
    render(h(DataTable<Row>, { caption: 'Goals', columns, rows, rowKey: (r) => r.id, truncate: true, density: 'compact' }));
    expect(screen.getAllByRole('row')).toHaveLength(501); // the header and 500 rows
    const cell = screen.getAllByText(SIXTY)[0] as HTMLElement;
    expect(cell.closest('td, th')?.textContent).toContain(SIXTY); // whole in the page (the narrow layout's label comes before it)
    expect(document.querySelector('table')?.closest('[data-truncate]')).not.toBeNull();
    const source = await moduleCss(new URL('./DataTable/DataTable.module.css', import.meta.url));
    expect(last(source, '.table')).toMatch(/table-layout:\s*fixed;/); // columns never resize with their content
    expect(last(source, '.root[data-truncate] .cell')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.root[data-truncate] .cell')).toMatch(/overflow:\s*hidden;/);
    expect(last(source, '.headCell')).toMatch(/white-space:\s*nowrap;/); // a long header stays on one line too
    expect(last(source, '.headCell')).toMatch(/overflow:\s*hidden;/);
  });

  it('without `truncate`, wraps a long cell where it is and never lets it leave the table', async () => {
    const source = await moduleCss(new URL('./DataTable/DataTable.module.css', import.meta.url));
    expect(last(source, '.cell', 'first')).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(last(source, '.root')).toMatch(/min-inline-size:\s*0;/);
  });
});

describe('stress: KpiStrip with seven tiles of seven-digit values', () => {
  it('keeps all seven, scrolling sideways, each value whole and on one line in a tile that does not shrink', async () => {
    render(
      h(KpiStrip, {
        'aria-label': 'Revenue',
        children: Array.from({ length: 7 }, (_, i) => h(KpiStripItem, { key: i, label: `A figure with a rather long label, number ${i + 1}`, value: '12,34,567', unit: '%', delta: { value: 1234567.8, unit: 'pts', period: 'vs the same quarter last year' } })),
      }),
    );
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(7);
    expect(screen.getAllByText('12,34,567')).toHaveLength(7);
    expect(document.querySelector('[data-scrolling]')).not.toBeNull();
    const source = await moduleCss(new URL('./KpiStrip/KpiStrip.module.css', import.meta.url));
    expect(last(source, '.value', 'first')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.figure')).toMatch(/overflow:\s*hidden;/);
    expect(last(source, '.track')).toMatch(/minmax\(var\(--layout-kpi-min\), 1fr\)/);
    expect(last(source, '.label')).toMatch(/overflow-wrap:\s*anywhere;/); // a long label wraps, never truncates, in the top row
    expect(last(source, '.helper')).toMatch(/overflow-wrap:\s*anywhere;/);
  });
});

describe('stress: Card with long titles', () => {
  it('keeps a long title on one line beside every slot of the header, the whole text in the page and in its tooltip', async () => {
    render(
      h(Card, { heading: LONG_TITLE, info: 'A definition.', view: h('i', null, 'v'), filter: h('i', null, 'f'), expand: { label: 'Expand' }, more: { label: 'More', items: [{ id: 'a', label: 'A' }] }, fixed: true }, h('p', null, 'body')),
    );
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.textContent).toBe(LONG_TITLE);
    expect(heading.getAttribute('title')).toBe(LONG_TITLE);
    const source = await moduleCss(new URL('./Card/Card.module.css', import.meta.url));
    expect(last(source, '.heading')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.heading')).toMatch(/overflow:\s*hidden;/);
    expect(last(source, '.heading')).toMatch(/min-inline-size:\s*0;/);
    expect(last(source, '.titles')).toMatch(/min-inline-size:\s*min\(100%, 16ch\);/); // the title keeps a measure before the controls wrap under it
    expect(last(source, '.root[data-fixed]')).toMatch(/overflow:\s*hidden;/); // a fixed card never grows with its content
  });
});

describe('stress: BarList and SummaryRow with long labels', () => {
  it('keeps each bar list row to one line with its number column fixed, however long the label or the number', async () => {
    render(h(BarList, { 'aria-label': 'Goals', rows: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, label: LONG_TITLE, value: 1234567 - i })) }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getAllByText('12,34,567')).toHaveLength(1);
    expect(within(screen.getAllByRole('listitem')[0] as HTMLElement).getByText(LONG_TITLE).getAttribute('title')).toBe(LONG_TITLE);
    const source = await moduleCss(new URL('./BarList/BarList.module.css', import.meta.url));
    expect(last(source, '.label', 'first')).toMatch(/white-space:\s*nowrap;/); // one line wider than a phone; on a phone it wraps above its bar
    expect(last(source, '.label', 'first')).toMatch(/overflow:\s*hidden;/);
    expect(last(source, '.value', 'first')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.row')).toMatch(/calc\(var\(--space-12\) \+ var\(--space-6\)\)/); // 72: seven digits at 14 fit
  });

  it('keeps each summary column to two lines (a label and a value), each fading at its edge', async () => {
    render(h(SummaryRow, { 'aria-label': 'Summary', columns: Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, label: LONG_TITLE, value: LONG_TITLE })) }));
    expect(document.querySelectorAll('dt')).toHaveLength(6);
    const source = await moduleCss(new URL('./SummaryRow/SummaryRow.module.css', import.meta.url));
    expect(last(source, '.label,\n  .value')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.column')).toMatch(/min-inline-size:\s*0;/);
    expect(last(source, '.list')).toMatch(/minmax\(0, 1fr\)/);
  });
});

describe('stress: FilterSelect with 200 options of 60-character names', () => {
  const options = Array.from({ length: 200 }, (_, i) => ({ id: `d${i}`, name: `${String(i + 1).padStart(3, '0')} ${SIXTY}`.slice(0, 60) }));
  const labels = { search: 'Search departments', noMatches: 'No departments match' };

  it('opens with every option in a searchable list, without lag, and the trigger stays one box whatever is chosen', async () => {
    expect(options.every((o) => o.name.length === 60)).toBe(true);
    render(h(FilterSelect, { label: 'Department', allLabel: 'All', options, value: 'd199', onChange: () => undefined, labels }));
    const trigger = screen.getByRole('button', { name: /^Department:/ });
    expect(trigger.getAttribute('aria-label')).toBe(`Department: ${options[199]?.name}`); // the whole name is the control's name
    const started = performance.now();
    await act(async () => {
      fireEvent.click(trigger);
    });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(201); // All, then 200
    expect(screen.getByRole('searchbox', { name: 'Search departments' })).toBeTruthy();
    expect(performance.now() - started).toBeLessThan(3000); // 200 rows open at once; happy-dom is the slow case
    const search = screen.getByRole('searchbox', { name: 'Search departments' });
    const typed = performance.now();
    act(() => fireEvent.change(search, { target: { value: '150' } }));
    expect(within(screen.getByRole('menu')).getAllByRole('menuitemradio').length).toBeGreaterThan(0);
    expect(within(screen.getByRole('menu')).getAllByRole('menuitemradio').length).toBeLessThan(10);
    expect(performance.now() - typed).toBeLessThan(2000);
    const source = await moduleCss(new URL('./FilterSelect/FilterSelect.module.css', import.meta.url));
    expect(last(source, '.words')).toMatch(/overflow:\s*hidden;/);
    expect(last(source, '.text')).toMatch(/white-space:\s*nowrap;/);
    expect(last(source, '.trigger')).toMatch(/max-inline-size:\s*calc\(var\(--space-16\) \* 4\);/); // 256, however long the name
    expect(last(source, '.scroll')).toMatch(/max-block-size:\s*40svh;/); // the list scrolls in the ScrollArea; it never grows past the screen
  });
});
