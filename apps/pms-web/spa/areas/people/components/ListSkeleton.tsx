// A view's body while it loads: its toolbar and a table of bars, in the boxes the loaded view uses. The route's skeleton
// (../skeleton.tsx) and the lazy boundary around the admin views both draw it, so the page never moves when either ends.
// It is imported by ../skeleton.tsx, so it is in the eager bundle.
import { DataTable, type DataTableColumn, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import type { PeopleView } from '../model.ts';
import type { ListFilters } from '../queries.ts';
import { FilterBar } from './FilterBar.tsx';
import { ViewStack } from './frames.tsx';

type Skeleton = DataTableColumn<never>;

/** The tables' columns, as cells of nothing: the skeleton's table has the loaded table's column boxes. */
const columnsOf = (ids: readonly string[], headers: Readonly<Record<string, string>>): Skeleton[] =>
  ids.map((id) => ({ id, header: headers[id] ?? id, cell: () => null, ...(id === 'actions' ? { hideHeader: true } : {}) }));

const DIRECTORY = columnsOf(['person', 'designation', 'department', 'manager'], PEOPLE.directory.columns);
const ROSTER = columnsOf(['person', 'department', 'manager', 'state', 'actions'], PEOPLE.admin.columns);
const DEPARTMENTS = columnsOf(['name', 'parent', 'head', 'people', 'actions'], PEOPLE.departments.columns);

const TABLES = {
  directory: { caption: PEOPLE.directory.caption, columns: DIRECTORY },
  admin: { caption: PEOPLE.admin.caption, columns: ROSTER },
  departments: { caption: PEOPLE.departments.caption, columns: DEPARTMENTS },
} as const satisfies Record<PeopleView, { caption: string; columns: Skeleton[] }>;

export function ListSkeleton({ view, filters }: { view: PeopleView; filters: ListFilters }): ReactNode {
  const table = TABLES[view];
  return (
    <ViewStack>
      {view === 'departments' ? (
        <Toolbar aria-label={PEOPLE.departments.caption} />
      ) : (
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
      <DataTable caption={table.caption} columns={table.columns} rows={[]} rowKey={() => ''} loading />
    </ViewStack>
  );
}
