// A view's body while it loads: its toolbar, the figures where the view has them, and the table's card with a table of bars, in
// the boxes the loaded view uses. The route's skeleton (../skeleton.tsx) and the lazy boundary around the admin views both draw
// it, so the page never moves when either ends. It is imported by ../skeleton.tsx, so it is in the eager bundle.
import { Button, type DataTableColumn, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../../shared/copy.ts';
import { Dash } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import type { PeopleView } from '../model.ts';
import type { ListFilters } from '../queries.ts';
import { FilterBar } from './FilterBar.tsx';
import { TableCard } from './TableCard.tsx';

type Skeleton = DataTableColumn<never>;

/** The tables' columns, as cells of nothing: the skeleton's table has the loaded table's column boxes. */
const columnsOf = (ids: readonly string[], headers: Readonly<Record<string, string>>): Skeleton[] =>
  ids.map((id) => ({ id, header: headers[id] ?? id, cell: () => null, ...(id === 'actions' ? { hideHeader: true } : {}) }));

const DIRECTORY = columnsOf(['person', 'designation', 'department', 'manager'], PEOPLE.directory.columns);
const ROSTER = columnsOf(['person', 'department', 'manager', 'state', 'actions'], PEOPLE.admin.columns);
const DEPARTMENTS = columnsOf(['name', 'parent', 'head', 'people'], PEOPLE.departments.columns);

const TABLES = {
  directory: { heading: PEOPLE.cards.directory, info: PEOPLE.cards.info.directory, caption: PEOPLE.directory.caption, columns: DIRECTORY },
  admin: { heading: PEOPLE.cards.admin, info: PEOPLE.cards.info.admin, caption: PEOPLE.admin.caption, columns: ROSTER },
  departments: { heading: PEOPLE.cards.departments, info: PEOPLE.cards.info.departments, caption: PEOPLE.departments.caption, columns: DEPARTMENTS },
} as const satisfies Record<PeopleView, { heading: string; info: string; caption: string; columns: Skeleton[] }>;

export function ListSkeleton({ view, filters, tiles }: { view: PeopleView; filters: ListFilters; tiles?: ReactNode }): ReactNode {
  const table = TABLES[view];
  return (
    <Dash>
      {view === 'departments' ? (
        <Toolbar aria-label={PEOPLE.filters.departmentsLabel} />
      ) : (
        <FilterBar
          label={view === 'admin' ? PEOPLE.filters.adminLabel : PEOPLE.filters.label}
          q={filters.q}
          department={filters.department}
          state={filters.state}
          showState={view === 'admin'}
          departments={[]}
          {...(view === 'admin' ? { actions: <Button isPending pendingLabel={PAGE_STATES.reloading}>{PEOPLE.admin.addMany}</Button> } : {})}
          onChange={() => undefined}
        />
      )}
      {view === 'departments' ? null : tiles}
      <TableCard heading={table.heading} info={table.info} caption={table.caption} columns={table.columns} rows={[]} rowKey={() => ''} loading {...(view === 'admin' ? { density: 'regular' as const } : {})} />
    </Dash>
  );
}
