// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { createPortal } from 'react-dom';
import { RouterProvider } from 'react-aria-components';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { SKELETON_DELAY_MS, SKELETON_ROWS } from '../Skeleton/Skeleton.tsx';
import { DataTable, type DataTableColumn, type DataTableProps, columnOrderViolations } from './DataTable.tsx';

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

  it('moves an end-aligned sortable header to the end of its cell, with its words where the column\'s figures end (a flex row ignores text-align)', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    expect(declarations(source, '.headCell[data-align="end"] > .headLabel:has(.sortButton)').join(' ')).toMatch(/justify-content:\s*flex-end/);
    expect(declarations(source, '.headCell[data-align="end"] .sortButton').join(' ')).toMatch(/flex-direction:\s*row-reverse/);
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
    const { rerender } = render(table({ rows: [], loading: true, empty: { message: 'No people yet' } }));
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

  it('with no rows it is its ghost in its own columns with the line over it: no header row, no body row (O-02)', () => {
    render(table({ rows: [], empty: { message: 'No people yet', action: h('button', null, 'Add people') } }));
    expect(document.querySelector('thead')).toBeNull();
    expect(bodyRows()).toHaveLength(0);
    expect(screen.getByText('No people yet').tagName).toBe('P');
    expect(screen.getByRole('button', { name: 'Add people' })).toBeTruthy();
    expect(root().dataset['empty']).toBe('true');
    expect(document.querySelector('[data-component="placeholder"][data-kind="table"] [data-part="row"]')?.children).toHaveLength(COLUMNS.length);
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

    it('follows it when the table sits in a box that is itself a tab stop (a card\'s scroll area), wherever on the row the click lands', () => {
      const navigate = vi.fn();
      const rowHref = (p: Person): string | undefined => (p.id === 'p1' ? `/people/${p.id}` : undefined);
      render(h(RouterProvider, { navigate, children: h('div', { tabIndex: 0, role: 'region', 'aria-label': 'Card' }, table({ rowHref })) }));
      for (const cell of ['Tech', 'Tech Manager A']) fireEvent.click(screen.getByText(cell).closest('td, th')!);
      fireEvent.click(screen.getAllByRole('row')[1]!);
      expect(navigate).toHaveBeenCalledTimes(3);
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

  describe('the numeric-columns-last rule', () => {
    const text = { id: 'name' };
    const number = { id: 'weight', align: 'end' as const };
    const actions = { id: 'actions', align: 'end' as const, hideHeader: true };

    it('accepts text columns, then numeric columns, then an actions column', () => {
      expect(columnOrderViolations([text, { id: 'stage' }, number, { id: 'share', align: 'end' as const }, actions])).toEqual([]);
      expect(columnOrderViolations([text, { id: 'menu', hideHeader: true }])).toEqual([]);
      expect(columnOrderViolations([])).toEqual([]);
    });

    it('names a start-aligned column that follows a numeric one', () => {
      expect(columnOrderViolations([text, { id: 'stage' }, number, { id: 'updated' }])).toEqual([
        'column "updated" is start-aligned but follows the numeric column "weight": numeric columns go last',
      ]);
    });

    it('lets a start-aligned actions column (a chevron or menu) follow, and no other', () => {
      expect(columnOrderViolations([text, number, { id: 'more', hideHeader: true }])).toEqual([]);
      expect(columnOrderViolations([text, number, { id: 'more' }, { id: 'later' }]).length).toBe(2);
    });

    it('fails the test that renders a table that breaks it, and right-aligns the numeric header with its values', () => {
      const columns: DataTableColumn<{ n: string }>[] = [
        { id: 'name', header: 'Goal', cell: (r) => r.n },
        { id: 'weight', header: 'Weight', align: 'end', cell: () => '40%' },
      ];
      render(h(DataTable<{ n: string }>, { caption: 'Goals', columns, rows: [{ n: 'A' }], rowKey: (r) => r.n }));
      expect(screen.getByRole('columnheader', { name: 'Weight' }).getAttribute('data-align')).toBe('end');
      cleanup();
      const bad = [columns[1]!, columns[0]!];
      expect(() => render(h(DataTable<{ n: string }>, { caption: 'Goals', columns: bad, rows: [{ n: 'A' }], rowKey: (r) => r.n }))).toThrow(/numeric columns go last/);
    });
  });

  it('stacks below 600 px with a label column that fits its labels, never breaks a word, and lets a value wrap instead of fading out', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const stacked = /@media \(width < 600px\) {([\s\S]*)}\s*}\s*$/.exec(source)?.[1] ?? '';
    const block = (selector: string) => new RegExp(`\\n    ${selector.replace(/[.[\]="()>]/g, '\\$&')} {([^}]*)}`).exec(stacked)?.[1] ?? '';
    expect(block('.row')).toMatch(/grid-template-columns:\s*fit-content\(40%\) minmax\(0, 1fr\);/); // as wide as the longest label, up to two fifths
    expect(block('.cell')).toMatch(/grid-template-columns:\s*subgrid;/);                        // every value in a card starts at the same x
    expect(block('.cell')).toMatch(/grid-column:\s*1 \/ -1;/);
    expect(block('.cellLabel')).toMatch(/overflow-wrap:\s*normal;/);                              // "Assessment", never "Assess / ment"
    // every cell, the title line too: nothing in a stacked row is cut (O-13)
    const value = /\.root\[data-truncate\] \.row > \.cell {([^}]*)}/.exec(stacked)?.[1] ?? '';
    expect(value).toMatch(/white-space:\s*normal;/);
    expect(value).toMatch(/overflow:\s*visible;/);
    expect(stacked).toMatch(/> \.content {[^}]*flex-wrap:\s*wrap;/);
    expect(stacked).toMatch(/> \.content {[^}]*mask-image:\s*none;/);                           // the fade is on the content box, and it is off when a value wraps
  });

  it('sets the header in the 12 token, never the 13 help size (ui-standards: table header is 12 muted)', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const head = declarations(source, '.headCell').join('\n');
    expect(head).toMatch(/font-size:\s*var\(--text-xs\);/);
    expect(head).toMatch(/line-height:\s*var\(--text-xs-lh\);/);
    expect(head).toMatch(/letter-spacing:\s*var\(--text-xs-tracking\);/);
    expect(head).toMatch(/color:\s*var\(--color-text-muted\);/);
    expect(head).not.toMatch(/--text-help/);
  });

  it('keeps every hairline whole: a fade is a mask on the text box inside a cell, never on the cell that holds the border', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const mask = /mask-image:\s*linear-gradient/;
    // the cells that draw a rule carry no mask, at any selector
    for (const selector of ['.headCell', '.cell', '.root[data-truncate] .cell']) {
      expect(declarations(source, selector).join('\n'), selector).not.toMatch(/mask-image/);
    }
    // the fade sits on the inner boxes
    expect(declarations(source, '.headLabel').join('\n')).toMatch(mask);
    expect(declarations(source, '.root[data-truncate] .content').join('\n')).toMatch(mask);
    // the rules stay on the cells
    expect(declarations(source, '.headCell').join('\n')).toMatch(/border-block-end:\s*var\(--size-border\) solid var\(--color-border\);/);
    expect(declarations(source, '.cell').join('\n')).toMatch(/border-block-end:\s*var\(--size-border\) solid var\(--color-border-subtle\);/);
  });

  it('renders each header word inside the inner fade box, so the cell itself is never masked', () => {
    const columns: DataTableColumn<{ n: string }>[] = [
      { id: 'name', header: 'Goal', sortable: true, cell: (r) => r.n },
      { id: 'weight', header: 'Weight', align: 'end', cell: () => '40%' },
    ];
    render(h(DataTable<{ n: string }>, { caption: 'Goals', columns, rows: [{ n: 'A' }], rowKey: (r) => r.n }));
    for (const name of ['Goal', 'Weight']) {
      const th = screen.getByRole('columnheader', { name });
      expect(th.children).toHaveLength(1);
      expect(th.firstElementChild?.tagName).toBe('SPAN');
    }
    expect(screen.getByRole('button', { name: 'Goal' }).parentElement?.parentElement).toBe(screen.getByRole('columnheader', { name: 'Goal' }));
  });

  it('pads a regular row 5.5 around a 32 content box, so a one-line row is 44 even with a control in it, with compact at 32 and control at 48', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const rule = (selector: string) => new RegExp(`(?:^|\\n)  ${selector.replace(/[.[\]="()]/g, '\\$&')} {([^}]*)}`).exec(source)?.[1] ?? '';
    // 5.5 + 32 + 5.5 + the 1 px rule = 44
    expect(rule('.cell')).toMatch(/padding:\s*calc\(\(var\(--size-row-regular\) - var\(--size-border\) - var\(--size-control-sm\)\) \/ 2\) var\(--space-3\);/);
    expect(rule('.content')).toMatch(/min-block-size:\s*var\(--size-control-sm\);/);
    expect(rule('.root[data-density="compact"] .cell')).toMatch(/padding-block:\s*var\(--size-row-compact-padding-block\);/);
    expect(rule('.root[data-density="compact"] .content')).toMatch(/min-block-size:\s*var\(--size-chip\);/);
    expect(rule('.root[data-density="control"] .cell')).toMatch(/padding-block:\s*var\(--size-row-control-padding-block\);/);
    expect(rule('.root[data-density="control"] .content')).toMatch(/min-block-size:\s*var\(--size-control-sm\);/);
    expect(rule('.headCell')).toMatch(/padding:\s*var\(--size-row-regular-padding-block\) var\(--space-3\);/); // the header row keeps its own
    // the last row keeps its 1 px rule, unseen, so it is 44 like the rest (a one-row table is 44, not 43)
    expect(rule('.row:last-child > .cell')).toMatch(/border-block-end-color:\s*transparent;/);
    expect(rule('.row:last-child > .cell')).not.toMatch(/border-block-end-width/);
    // so the empty body, five rows high, is exactly five rows: no rule to take off
    expect(rule('.emptyBox')).toMatch(/min-block-size:\s*calc\(var\(--size-row-regular\) \* 5\);/);
    expect(rule('.root[data-density="compact"] .emptyBox')).toMatch(/min-block-size:\s*calc\(var\(--size-row-compact\) \* 5\);/);
  });

  describe('one line to a cell', () => {
    it('is on by default: the table, its cells and each cell\'s content are marked, and a string cell carries its whole text as a tooltip', () => {
      render(table());
      expect(root().hasAttribute('data-truncate')).toBe(true);
      const cell = bodyRows()[0]!.children[0] as HTMLElement;
      expect(cell.getAttribute('title')).toBe('Tech Manager A');
    });

    it('a body row\'s cells each hold a label and one content box, and that box holds one run of text: no line breaks, no block of its own', () => {
      render(table());
      for (const row of bodyRows()) {
        for (const cell of row.children) {
          expect(cell.children).toHaveLength(2); // the label (shown only when stacked) and the content
          const content = cell.lastElementChild as HTMLElement;
          expect(content.querySelectorAll('br, p, div, ul, ol, li, h1, h2, h3, h4, h5, h6, table')).toHaveLength(0);
        }
      }
    });

    it('can be turned off, and then the table does not mark itself', () => {
      render(table({ truncate: false }));
      expect(root().hasAttribute('data-truncate')).toBe(false);
    });

    it('keeps each cell to one line from 600 px up: no wrapping, overflow clipped at the cell, the content faded at its edge', async () => {
      const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
      const rule = (selector: string) => new RegExp(`(?:^|\\n)  ${selector.replace(/[.[\]="()]/g, '\\$&')} {([^}]*)}`).exec(source)?.[1] ?? '';
      expect(rule('.root[data-truncate] .cell')).toMatch(/white-space:\s*nowrap;/);
      expect(rule('.root[data-truncate] .cell')).toMatch(/overflow:\s*hidden;/);
      expect(rule('.root[data-truncate] .content')).toMatch(/flex-wrap:\s*nowrap;/);
      expect(rule('.root[data-truncate] .content')).toMatch(/mask-image:\s*linear-gradient/);
    });
  });

  it('keeps every target at least 24 by 24 (WCAG 2.5.8): the sort button, the row link, and an icon button that a cell never squeezes', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const sort = declarations(source, '.sortButton').join('\n');
    expect(sort).toMatch(/min-block-size:\s*var\(--space-6\);/);
    expect(sort).toMatch(/min-inline-size:\s*var\(--space-6\);/);
    // the 24 high button gives back the 8 it adds to the 16 high line, so the header row stays 44
    expect(declarations(source, '.headLabel:has(.sortButton)').join('\n')).toMatch(/margin-block:\s*calc\(-1 \* var\(--space-1\)\);/);
    expect(declarations(source, '.rowLink').join('\n')).toMatch(/min-block-size:\s*var\(--space-6\);/);
    // a cell's fade lets a text link or button shrink to the cell, never an icon button (it was 22 wide in a narrow actions column)
    expect(source).toMatch(/\.content > :is\(a, button:not\(\[data-shape="icon"\]\)\)/);
    expect(source).not.toMatch(/\.content > :is\(a, button\) {/);
  });

  it('wraps a stacked value however the app wrapped it: white-space normal, min-width 0 and anywhere-breaking on the cell, its content and every box in it (O-13)', async () => {
    const source = await moduleCss(new URL('./DataTable.module.css', import.meta.url));
    const stacked = /@media \(width < 600px\) {([\s\S]*)}\s*}\s*$/.exec(source)?.[1] ?? '';
    // the rule that reaches the boxes inside .content (an app's one-line `white-space: nowrap` wrapper), above a single class's specificity
    const reach = /\.root \.row > \.cell > \.content :where\([^)]*\)[^{]*{([^}]*)}/.exec(stacked);
    expect(reach?.[1]).toMatch(/min-inline-size:\s*0;/);
    expect(reach?.[1]).toMatch(/white-space:\s*normal;/);
    expect(reach?.[1]).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(stacked).toMatch(/:where\(\*:not\([^)]*status-chip/); // a chip stays one line
    expect(stacked).toMatch(/:where\(\*:not\([^)]*\[data-component="status-chip"\] \*/); // and so do the words inside it
    // a link or button wider than its line wraps its own words, and nothing is clipped
    expect(stacked).toMatch(/\.content :is\(a, button:not\(\[data-shape="icon"\]\)\) {[^}]*overflow:\s*visible;/);
  });
});
