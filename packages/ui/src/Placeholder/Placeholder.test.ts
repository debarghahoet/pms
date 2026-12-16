// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AreaChart } from '../AreaChart/AreaChart.tsx';
import { BarChart } from '../BarChart/BarChart.tsx';
import { EmptyCard } from '../Card/EmptyCard.tsx';
import { ColumnChart } from '../ColumnChart/ColumnChart.tsx';
import { DataTable } from '../DataTable/DataTable.tsx';
import { EmptyState } from '../EmptyState/EmptyState.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { EmptyBody, Placeholder, type PlaceholderColumn, type PlaceholderKind, type PlaceholderSpec } from './Placeholder.tsx';

afterEach(cleanup);

const KINDS: PlaceholderKind[] = ['area', 'line', 'bar', 'column', 'gauge', 'donut', 'rows', 'table', 'kpi'];
const COLUMNS: PlaceholderColumn[] = [{ width: '40%' }, { width: '20%' }, { width: '20%', align: 'end' }, { width: '20%', align: 'end' }];
const specOf = (kind: PlaceholderKind): PlaceholderSpec => (kind === 'table' ? { kind, columns: COLUMNS } : { kind });
const ghosts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-component="placeholder"]')];

describe('Placeholder (ui-standards 4, Empty card)', () => {
  it.each(KINDS)('%s is hidden from screen readers, holds no digits and is not a status or series colour', (kind) => {
    render(h(Placeholder, specOf(kind)));
    const [ghost] = ghosts();
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.textContent ?? '').not.toMatch(/\d/);
    expect(ghost?.getAttribute('data-kind')).toBe(kind);
  });

  it('draws three rows for a list and a header and three rows for a table, "—" for a KPI tile, gridlines for a chart', () => {
    render(h('div', null, h(Placeholder, { kind: 'rows' }), h(Placeholder, { kind: 'table', columns: COLUMNS }), h(Placeholder, { kind: 'kpi' }), h(Placeholder, { kind: 'area' })));
    const [rows, table, kpi, area] = ghosts();
    expect(rows?.querySelectorAll('[data-part="row"]')).toHaveLength(3);
    expect(table?.querySelectorAll('[data-part="row"]')).toHaveLength(3);
    expect(table?.querySelectorAll('[data-part="head"]')).toHaveLength(1);
    // in the table's own columns: one cell a column in every row but the middle one, the line's (empty), the end-aligned columns' cells at their end
    const tableRows = [...(table?.querySelectorAll('[data-part="row"]') ?? [])];
    for (const row of [tableRows[0], tableRows[2]]) expect([...(row?.children ?? [])].map((c) => c.getAttribute('data-align'))).toEqual(['start', 'start', 'end', 'end']);
    expect(tableRows.map((row) => row.hasAttribute('data-band'))).toEqual([false, true, false]);
    expect(tableRows[1]?.children).toHaveLength(0);
    expect([...(rows?.querySelectorAll('[data-part="row"]') ?? [])].map((row) => row.hasAttribute('data-band'))).toEqual([false, true, false]);
    expect(table?.querySelector('[data-part="table"]')?.getAttribute('style')).toContain('--tracks: minmax(0, 40fr) minmax(0, 20fr) minmax(0, 20fr) minmax(0, 20fr)');
    expect(kpi?.textContent).toBe('—');
    expect(area?.querySelectorAll('[data-part="gridline"]').length).toBeGreaterThanOrEqual(3);
    expect(area?.textContent).toBe('');
  });

  it('is static, neutral and unlike the loading skeleton: no animation, no status or series colour, outlined rather than a flat fill', async () => {
    const source = await moduleCss(new URL('./Placeholder.module.css', import.meta.url));
    expect(source).not.toMatch(/animation|transition|@keyframes/);
    expect(source).not.toMatch(/--color-(success|danger|warning|waiting|accent|chart-(primary|series|positive))/);
    expect(source).not.toMatch(/--color-bg-subtle/); // the skeleton's fill
    expect(declarations(source, '.row').join(' ')).toMatch(/border:[^;]*dashed/);
    expect(declarations(source, '.gridline').join(' ')).toMatch(/dashed/);
  });

  it('places the line by one rule at every height: no box or fill of its own, the ghost leaves the centre clear', async () => {
    const source = await moduleCss(new URL('./Placeholder.module.css', import.meta.url));
    const over = declarations(source, '.over').join(' ');
    expect(over).not.toMatch(/background|border|box-shadow/); // nothing opaque over the ghost, so it is never cut
    expect(declarations(source, '.root').join(' ')).toMatch(/align-content:\s*center/); // the rows are around the centre
    expect(declarations(source, '.row[data-band]').join(' ')).toMatch(/min-block-size/);
    expect(declarations(source, '.row[data-band]').join(' ')).toMatch(/border:\s*0\b/); // the line sits over the placeholder, never in an outlined slot
    expect(declarations(source, '.wave').join(' ')).toMatch(/inset-block:\s*55%/); // the shapes keep below the centre
    const state = await moduleCss(new URL('../EmptyState/EmptyState.module.css', import.meta.url));
    expect(state).not.toMatch(/\.root\[data-ghost\] \.message[^{]*{[^}]*background/); // an empty panel's line has no patch either
  });

  it('puts one muted line, centred, over the ghost, with at most the one child it is given', () => {
    const { container } = render(h(EmptyBody, { kind: 'area', message: 'Weekly progress shows up after the first update.' }));
    expect(container.querySelectorAll('p')).toHaveLength(1);
    expect(container.querySelector('p')?.textContent).toContain('Weekly progress');
    expect(ghosts()).toHaveLength(1);
  });
});

describe('every empty path holds a placeholder', () => {
  const only = (kind: string): void => {
    expect(ghosts()).toHaveLength(1);
    expect(ghosts()[0]?.getAttribute('data-kind')).toBe(kind);
    expect(ghosts()[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(ghosts()[0]?.textContent ?? '').not.toMatch(/\d/);
  };

  it('area, column and bar charts', () => {
    render(h(AreaChart, { label: 'Progress', categories: [], series: [], emptyText: 'Nothing yet.' }));
    only('area');
    cleanup();
    render(h(AreaChart, { label: 'Progress', kind: 'columns', categories: [], series: [], emptyText: 'Nothing yet.' }));
    only('column');
    cleanup();
    render(h(ColumnChart, { label: 'Spread', categories: [], names: [], values: [], emptyText: 'Nothing yet.' }));
    only('column');
    cleanup();
    render(h(BarChart, { label: 'Stages', data: [], emptyText: 'Nothing yet.' }));
    only('bar');
  });

  it('an empty card takes its kind from what it stands for, with no default: a list, a KPI tile, a gauge, a table in its own columns', () => {
    render(h(EmptyCard, { heading: 'Tasks', message: 'Nothing is waiting.', kind: 'rows' }));
    only('rows');
    cleanup();
    render(h(EmptyCard, { heading: 'Open', message: 'Nothing yet.', height: 'kpi', kind: 'kpi' }));
    only('kpi');
    cleanup();
    render(h(EmptyCard, { heading: 'Cycle', message: 'No cycle yet.', kind: 'gauge' }));
    only('gauge');
    cleanup();
    render(h(EmptyCard, { heading: 'Goals', message: 'No goals yet.', kind: 'table', columns: COLUMNS }));
    only('table');
    expect(ghosts()[0]?.querySelector('[data-part="row"]')?.children).toHaveLength(4);
  });

  it('keeps the line\'s band as tall as the line and its button when there is one', () => {
    render(h(EmptyBody, { kind: 'rows', message: 'Nothing yet.' }));
    expect(ghosts()[0]?.hasAttribute('data-action')).toBe(false);
    cleanup();
    render(h(EmptyBody, { kind: 'rows', message: 'Nothing yet.' }, h('button', null, 'Add')));
    expect(ghosts()[0]?.hasAttribute('data-action')).toBe(true);
  });

  it('an empty table is its ghost in its own columns and the line over it: no header row of labels, no second ghost', () => {
    const columns = [{ id: 'a', header: 'A', cell: () => null }, { id: 'b', header: 'B', align: 'end' as const, cell: () => null }];
    render(h(DataTable, { caption: 'Targets', columns, rows: [], rowKey: () => 'x', empty: { message: 'No targets this quarter.' } }));
    expect(ghosts().map((g) => g.getAttribute('data-kind'))).toEqual(['table']);
    expect(ghosts()[0]?.querySelector('[data-part="row"]')?.children).toHaveLength(2);
    expect(document.querySelector('thead')).toBeNull();
    expect(document.querySelector('[data-component="empty-body"] p')?.textContent).toBe('No targets this quarter.'); // the same body an empty card of a table has
    expect(screen.getByText('No targets this quarter.')).toBeTruthy();
  });

  it('an empty panel holds the ghost it is given, and a compact one can have none', () => {
    render(h(EmptyState, { title: 'No people yet.', reserveRows: 6, bordered: true, placeholder: { kind: 'table', columns: COLUMNS } }));
    only('table');
    cleanup();
    render(h(EmptyState, { title: 'Nothing here.', placeholder: { kind: 'rows' } }));
    only('rows');
    cleanup();
    render(h(EmptyState, { title: 'Nothing here.', size: 'compact', placeholder: false }));
    expect(ghosts()).toHaveLength(0);
  });
});
