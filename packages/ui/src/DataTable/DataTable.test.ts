// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { createPortal } from 'react-dom';
import { RouterProvider } from 'react-aria-components';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKELETON_DELAY_MS, SKELETON_ROWS } from '../Skeleton/Skeleton.tsx';
import { DataTable, type DataTableColumn, type DataTableProps } from './DataTable.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

interface Person { id: string; name: string; team: string; goals: number }

const PEOPLE: Person[] = [
  { id: 'p1', name: 'Tech Manager A', team: 'Tech', goals: 4 },
  { id: 'p2', name: 'Marketing Lead B', team: 'Marketing', goals: 12 },
];

const COLUMNS: DataTableColumn<Person>[] = [
  { id: 'name', header: 'Name', cell: (p) => p.name, width: '40%' },
  { id: 'team', header: 'Team', cell: (p) => p.team },
  { id: 'goals', header: 'Goals', cell: (p) => String(p.goals), align: 'end' },
  { id: 'actions', header: 'Actions', cell: (p) => h('button', { type: 'button' }, `Edit ${p.name}`), hideHeader: true },
];

function table(extra: Partial<DataTableProps<Person>> = {}): ReactElement {
  return h(DataTable<Person>, { caption: 'People', columns: COLUMNS, rows: PEOPLE, rowKey: (p) => p.id, ...extra });
}

const root = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="data-table"]')!;
const bodyRows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('tbody > tr')];

describe('DataTable', () => {
  it('is a native table named by its caption, with column headers and a row header per row', () => {
    render(table());
    const t = screen.getByRole('table', { name: 'People' });
    expect(t.tagName).toBe('TABLE');
    expect(t.querySelector('caption')?.textContent).toBe('People');
    expect(within(t).getAllByRole('columnheader').map((th) => [th.tagName, th.getAttribute('scope'), th.textContent])).toEqual([
      ['TH', 'col', 'Name'], ['TH', 'col', 'Team'], ['TH', 'col', 'Goals'], ['TH', 'col', 'Actions'],
    ]);
    expect(within(t).getAllByRole('rowheader').map((th) => [th.tagName, th.getAttribute('scope')])).toEqual([['TH', 'row'], ['TH', 'row']]);
    expect(bodyRows()).toHaveLength(2);
    expect(within(bodyRows()[1]!).getAllByRole('cell')).toHaveLength(3);
    expect(root().dataset['density']).toBe('regular');
  });

  it('writes every cell\'s column header into the cell, for the stacked layout below 600 px', () => {
    render(table());
    const cells = [...bodyRows()[0]!.children];
    expect(cells.map((c) => c.firstElementChild?.textContent)).toEqual(['Name', 'Team', 'Goals', 'Actions']);
    expect(cells.map((c) => c.lastElementChild?.textContent)).toEqual(['Tech Manager A', 'Tech', '4', 'Edit Tech Manager A']);
  });

  it('marks alignment, the column width and a hidden header', () => {
    render(table());
    const heads = screen.getAllByRole('columnheader');
    expect(heads.map((th) => th.dataset['align'])).toEqual(['start', 'start', 'end', 'start']);
    expect(heads[0]?.style.inlineSize).toBe('40%');
    expect(heads[1]?.style.inlineSize).toBe('');
    const cells = [...bodyRows()[0]!.children] as HTMLElement[];
    expect(cells.map((c) => c.dataset['align'])).toEqual(['start', 'start', 'end', 'start']);
    expect(cells.map((c) => c.dataset['header'])).toEqual(['shown', 'shown', 'shown', 'hidden']);
    expect(root().style.getPropertyValue('--columns')).toBe('4');
  });

  it('shows the caption only when asked, and keeps it as the name either way', () => {
    render(table({ showCaption: true }));
    const caption = document.querySelector('caption');
    expect(caption?.getAttribute('data-shown')).toBe('true');
    expect(caption?.children).toHaveLength(0); // plain text, not the visually hidden box
    expect(screen.getByRole('table', { name: 'People' })).toBeTruthy();
  });

  it('while loading shows 5 rows of bars in the real cells, busy, then the rows in the same table', () => {
    const { rerender } = render(table({ rows: [], loading: true, empty: h('p', null, 'No people yet') }));
    expect(root().getAttribute('aria-busy')).toBe('true');
    expect(root().dataset['skeleton']).toBe('pending');
    expect(bodyRows()).toHaveLength(SKELETON_ROWS);
    expect(bodyRows().every((tr) => tr.children.length === COLUMNS.length && tr.querySelectorAll('[data-component="skeleton-bar"]').length === COLUMNS.length)).toBe(true);
    expect(screen.queryByText('No people yet')).toBeNull();
    expect(document.querySelectorAll('thead th')).toHaveLength(4); // the real headers are in the box from the start
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(root().dataset['skeleton']).toBe('shown');
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
    const before = screen.getByRole('table');
    rerender(table());
    expect(screen.getByRole('table')).toBe(before);
    expect(root().hasAttribute('aria-busy')).toBe(false);
    expect(bodyRows()).toHaveLength(2);
    expect(document.querySelector('[data-component="skeleton-bar"]')).toBeNull();
  });

  it('shows the empty content in one cell across the columns when there are no rows', () => {
    render(table({ rows: [], empty: h('p', null, 'No people yet') }));
    expect(bodyRows()).toHaveLength(1);
    const cell = within(bodyRows()[0]!).getByRole('cell');
    expect(cell.getAttribute('colspan')).toBe('4');
    expect(cell.textContent).toBe('No people yet');
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
  });

  it('with no rows and no empty content, renders just the header', () => {
    render(table({ rows: [] }));
    expect(bodyRows()).toHaveLength(0);
  });

  describe('row link', () => {
    const linked = (navigate: (path: string) => void): ReactElement =>
      h(RouterProvider, { navigate, children: table({ rowHref: (p) => (p.id === 'p1' ? `/people/${p.id}` : undefined) }) });

    it('puts one real link in the row header, named by its content, only on rows that have a page', () => {
      render(linked(vi.fn()));
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(1);
      expect(links[0]?.textContent).toBe('Tech Manager A');
      expect(links[0]?.getAttribute('href')).toBe('/people/p1');
      expect(links[0]?.closest('th')?.getAttribute('scope')).toBe('row');
      expect(bodyRows().map((tr) => tr.dataset['link'])).toEqual(['true', undefined]);
    });

    it('follows the link once when the row\'s own space is clicked', () => {
      const navigate = vi.fn();
      render(linked(navigate));
      fireEvent.click(screen.getByText('Tech').closest('td')!);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0]?.[0]).toBe('/people/p1');
    });

    it('does not follow it for a click inside something the row opened in a portal (a dialog, a menu)', () => {
      const navigate = vi.fn();
      const columns: DataTableColumn<Person>[] = [
        { id: 'name', header: 'Name', cell: (p) => p.name },
        { id: 'more', header: 'More', cell: () => createPortal(h('p', { 'data-testid': 'overlay' }, 'Dialog text'), document.body) },
      ];
      render(h(RouterProvider, { navigate, children: table({ columns, rows: PEOPLE.slice(0, 1), rowHref: (p) => `/people/${p.id}` }) }));
      fireEvent.click(screen.getByTestId('overlay'));
      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not follow it for a click on a control in the row, a modified click, or a row without a page', () => {
      const navigate = vi.fn();
      render(linked(navigate));
      fireEvent.click(screen.getByRole('button', { name: 'Edit Tech Manager A' }));
      fireEvent.click(screen.getByText('Tech').closest('td')!, { metaKey: true });
      fireEvent.click(screen.getByText('Marketing').closest('td')!);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
