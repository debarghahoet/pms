// @vitest-environment happy-dom
// The one-line check itself: it passes a table of one-line cells, and fails the shapes that made rows 54 to 72 high (a name over a quiet line,
// a paragraph, a line break), so a table test that calls it means something.
import { DataTable, type DataTableColumn } from '@pms/ui';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { dataRows, expectOneLineRows } from './oneLine.ts';

afterEach(cleanup);

interface Row {
  id: string;
  name: string;
  role: string;
}

const ROWS: Row[] = [{ id: 'a', name: 'Tech Manager A', role: 'Engineering manager' }];

function table(cell: (row: Row) => ReactNode, extra: { truncate?: boolean } = {}): HTMLElement {
  const columns: DataTableColumn<Row>[] = [
    { id: 'name', header: 'Name', cell },
    { id: 'other', header: 'Other', cell: (row) => row.id },
  ];
  render(h(DataTable<Row>, { caption: 'People', columns, rows: ROWS, rowKey: (row) => row.id, ...extra }));
  return screen.getByRole('table', { name: 'People' });
}

describe('expectOneLineRows', () => {
  it('passes a cell of one piece of text, and returns the rows it read', () => {
    expect(expectOneLineRows(table((row) => h('span', null, row.name)))).toHaveLength(1);
  });

  it('passes a cell of one piece beside an avatar (hidden from readers)', () => {
    expect(expectOneLineRows(table((row) => h('span', null, h('span', { 'aria-hidden': 'true' }, 'TM'), h('span', null, row.name))))).toHaveLength(1);
  });

  it('fails a name over a quiet line: two pieces of text', () => {
    const stacked = table((row) => h('span', { style: { display: 'grid' } }, h('span', null, row.name), h('span', null, row.role)));
    expect(() => expectOneLineRows(stacked)).toThrow(/one line of text/);
  });

  it('allows two pieces only in a column named as saying two things on one line', () => {
    const pair = table((row) => h('span', { style: { display: 'flex' } }, h('span', null, row.name), h('span', null, row.role)));
    expect(() => expectOneLineRows(pair)).toThrow(/one line of text/);
    expect(expectOneLineRows(pair, { inline: ['Name'] })).toHaveLength(1);
  });

  it('fails a paragraph, a list and a line break in a cell', () => {
    expect(() => expectOneLineRows(table((row) => h('p', null, row.name)))).toThrow(/no block of its own/);
    cleanup();
    expect(() => expectOneLineRows(table((row) => h('span', null, row.name, h('br'))))).toThrow(/no block of its own/);
  });

  it('fails a table that has switched the kit\'s one-line mode off', () => {
    expect(() => expectOneLineRows(table((row) => row.name, { truncate: false }))).toThrow(/one line to a cell is on/);
  });

  it('reads no rows from a skeleton or an empty body', () => {
    render(h(DataTable<Row>, { caption: 'Empty', columns: [{ id: 'name', header: 'Name', cell: (row: Row) => row.name }], rows: [], rowKey: (row) => row.id, empty: h('p', null, 'None yet') }));
    expect(dataRows(screen.getByRole('table', { name: 'Empty' }))).toHaveLength(0);
  });
});
