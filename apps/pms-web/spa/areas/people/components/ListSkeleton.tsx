// A view's body while it loads: its toolbar, the table's card with a table of bars and the figures after it where the view has them, in
// the boxes the loaded view uses. The route's skeleton (../skeleton.tsx) and the lazy boundary around the admin views both draw
// it, so the page never moves when either ends. It is imported by ../skeleton.tsx, so it is in the eager bundle.
import type { DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { Dash } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import type { PeopleView } from '../model.ts';
import type { ListFilters } from '../queries.ts';
import { FilterBar } from './FilterBar.tsx';
import { TableCard } from './TableCard.tsx';

type Skeleton = DataTableColumn<never>;

/** The tables' columns, as cells of nothing: the skeleton's table has the loaded table's column boxes. */
type Words = Readonly<Record<string, string>>;
const columnsOf = (ids: readonly string[], headers: Words, widths: Words): Skeleton[] =>
  ids.map((id) => ({
    id,
    header: headers[id] ?? id,
    cell: () => null,
    ...(widths[id] === undefined ? {} : { width: widths[id] }),
    ...(id === 'actions' ? { hideHeader: true, align: 'end' as const } : id === 'people' ? { align: 'end' as const } : {}),
  }));

// the ids and widths are the loaded tables' (list/directoryColumns.tsx, list/adminColumns.tsx, departments/columns.tsx)
const DIRECTORY = columnsOf(['person', 'designation', 'department', 'manager'], PEOPLE.directory.columns, { person: '30%' });
const ROSTER = columnsOf(['person', 'email', 'department', 'manager', 'state', 'invitation', 'actions'], PEOPLE.admin.columns, {
  person: '18%',
  email: '25%',
  department: '12%',
  manager: '16%',
  state: '11%',
  invitation: '14%',
  actions: '4%',
});
const DEPARTMENTS = columnsOf(['name', 'parent', 'head', 'people'], PEOPLE.departments.columns, { name: '22%', parent: '18%', head: '28%' });

const TABLES = {
  directory: { heading: PEOPLE.cards.directory, info: PEOPLE.cards.info.directory, caption: PEOPLE.directory.caption, columns: DIRECTORY },
  admin: { heading: PEOPLE.cards.admin, info: PEOPLE.cards.info.admin, caption: PEOPLE.admin.caption, columns: ROSTER },
  departments: { heading: PEOPLE.cards.departments, info: PEOPLE.cards.info.departments, caption: PEOPLE.departments.caption, columns: DEPARTMENTS },
  tree: { heading: PEOPLE.cards.departments, info: PEOPLE.cards.info.departments, caption: PEOPLE.departments.caption, columns: DEPARTMENTS },
} as const satisfies Record<PeopleView, { heading: string; info: string; caption: string; columns: Skeleton[] }>;

export function ListSkeleton({ view, filters, tiles }: { view: PeopleView; filters: ListFilters; tiles?: ReactNode }): ReactNode {
  const table = TABLES[view];
  return (
    <Dash>
      {view === 'departments' ? null : (
        <FilterBar
          label={view === 'admin' ? PEOPLE.filters.adminLabel : PEOPLE.filters.label}
          q={filters.q}
          department={filters.department}
          state={filters.state}
          showState={view === 'admin'}
          departments={[]}
          onChange={() => undefined}
        />
      )}
      <TableCard heading={table.heading} info={table.info} caption={table.caption} columns={table.columns} rows={[]} rowKey={() => ''} loading />
      {view === 'departments' ? null : tiles}
    </Dash>
  );
}
