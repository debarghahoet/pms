// The departments, for an admin: a table of them with their parent, head and people, in a card that pages, and the button that
// adds one. Adding and editing are in the dialog (./DepartmentDialog.tsx), opened by the address (`?dept=new`, `?dept=<id>`). The
// whole list is read at once, so the pages are cut here.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Pager, Toolbar } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { Dash } from '../../_kit/dash.tsx';
import { TableCard } from '../components/TableCard.tsx';
import { PEOPLE } from '../copy.ts';
import { PAGE_SIZE } from '../queries.ts';
import { departmentColumns } from './columns.tsx';

export interface DepartmentsViewProps {
  departments: readonly WsPeopleDepartment[];
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  onAdd: () => void;
  /** The address that opens a department's dialog: the row's link. */
  editHref: (departmentId: string) => string;
}

const PAGER = {
  range: (from: number, to: number, total: number): string => (total === 0 ? '' : PEOPLE.pager.shown(from, to, total)),
  previous: PEOPLE.pager.previous,
  next: PEOPLE.pager.next,
  first: PEOPLE.pager.first,
  last: PEOPLE.pager.last,
};

export function DepartmentsView({ departments, peopleHref, onAdd, editHref }: DepartmentsViewProps): ReactNode {
  const viewOnly = useViewOnly();
  const words = PEOPLE.departments;
  const write = viewOnlyProps(viewOnly);
  const [start, setStart] = useState(0);
  // a department removed since leaves the page it was on empty: step back to the first
  const from = start >= departments.length ? 0 : start;
  return (
    <Dash>
      <Toolbar
        aria-label={PEOPLE.filters.departmentsLabel}
        end={
          <Button {...write} onPress={onAdd}>
            {words.add}
          </Button>
        }
      />
      <TableCard
        heading={PEOPLE.cards.departments}
        info={PEOPLE.cards.info.departments}
        caption={words.caption}
        columns={departmentColumns({ peopleHref })}
        rowHref={(d) => editHref(d.id)}
        rows={departments.slice(from, from + PAGE_SIZE)}
        rowKey={(d) => d.id}
        empty={departments.length === 0 ? { message: `${words.empty.title}. ${words.empty.body}`, ...(viewOnly ? {} : { action: { label: words.add, onPress: onAdd } }) } : undefined}
        footer={<Pager start={from} pageSize={PAGE_SIZE} total={departments.length} labels={PAGER} onChange={setStart} />}
      />
    </Dash>
  );
}
