// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AreaChart } from '../AreaChart/AreaChart.tsx';
import { BarChart } from '../BarChart/BarChart.tsx';
import { EmptyCard } from '../Card/EmptyCard.tsx';
import { ColumnChart } from '../ColumnChart/ColumnChart.tsx';
import { DataTable } from '../DataTable/DataTable.tsx';
import { EmptyState } from '../EmptyState/EmptyState.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { EmptyBody, Placeholder, type PlaceholderKind } from './Placeholder.tsx';

afterEach(cleanup);

const KINDS: PlaceholderKind[] = ['area', 'line', 'bar', 'column', 'gauge', 'donut', 'rows', 'table', 'kpi'];
const ghosts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-component="placeholder"]')];

describe('Placeholder (ui-standards 4, Empty card)', () => {
  it.each(KINDS)('%s is hidden from screen readers, holds no digits and is not a status or series colour', (kind) => {
    render(h(Placeholder, { kind }));
    const [ghost] = ghosts();
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.textContent ?? '').not.toMatch(/\d/);
    expect(ghost?.getAttribute('data-kind')).toBe(kind);
  });

  it('draws three rows for a list and a header and three rows for a table, "—" for a KPI tile, gridlines for a chart', () => {
    render(h('div', null, h(Placeholder, { kind: 'rows' }), h(Placeholder, { kind: 'table' }), h(Placeholder, { kind: 'kpi' }), h(Placeholder, { kind: 'area' })));
    const [rows, table, kpi, area] = ghosts();
    expect(rows?.querySelectorAll('[data-part="row"]')).toHaveLength(3);
    expect(table?.querySelectorAll('[data-part="row"]')).toHaveLength(3);
    expect(table?.querySelectorAll('[data-part="head"]')).toHaveLength(1);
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

  it('an empty card takes its kind from what it stands for: a list by default, a KPI tile at the KPI row', () => {
    render(h(EmptyCard, { heading: 'Tasks', message: 'Nothing is waiting.' }));
    only('rows');
    cleanup();
    render(h(EmptyCard, { heading: 'Open', message: 'Nothing yet.', height: 'kpi' }));
    only('kpi');
    cleanup();
    render(h(EmptyCard, { heading: 'Cycle', message: 'No cycle yet.', kind: 'gauge' }));
    only('gauge');
  });

  it('an empty table body, which is the stacked cards below 600 as well', () => {
    render(h(DataTable, { caption: 'Targets', columns: [{ id: 'a', header: 'A', cell: () => null }], rows: [], rowKey: () => 'x', empty: h(EmptyState, { title: 'No targets this quarter.', reserveRows: 6, bordered: true }) }));
    const kinds = ghosts().map((g) => g.getAttribute('data-kind'));
    expect(kinds).toEqual(['table', 'table']); // the table's own, and the one its empty state brings, which its CSS hides
  });

  it('an empty panel that reserves four rows or more holds a table\'s ghost, a smaller one three quiet rows, a compact one none', () => {
    render(h(EmptyState, { title: 'No people yet.', reserveRows: 6, bordered: true }));
    only('table');
    cleanup();
    render(h(EmptyState, { title: 'Nothing here.' }));
    only('rows');
    cleanup();
    render(h(EmptyState, { title: 'Nothing here.', size: 'compact' }));
    expect(ghosts()).toHaveLength(0);
  });
});
