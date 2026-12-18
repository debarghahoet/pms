import type { PilotPeriod, WsPeopleDepartment } from '@pms/contracts/api';
import { type DataTableColumn, Link } from '@pms/ui';
import { PeriodMenu } from './PeriodMenu.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { Muted, Name, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';

export interface DepartmentColumnsOptions {
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  /** The pilot's default period of each department, with its change; absent in the full product, which has no such column. */
  period?: { of: (departmentId: string) => PilotPeriod | undefined; set: (departmentId: string, period: PilotPeriod) => void; viewOnly: boolean };
}

/** The departments table's columns: the name leads and carries the row's link (it opens the department's dialog), and the people are a link to the directory filtered to them, last. */
export function departmentColumns({ peopleHref, period }: DepartmentColumnsOptions): DataTableColumn<WsPeopleDepartment>[] {
  const words = PEOPLE.departments;
  return [
    { id: 'name', header: words.columns.name, cell: (d) => <Name>{d.name}</Name>, title: (d) => d.name, width: '22%' },
    { id: 'parent', header: words.columns.parent, cell: (d) => <Wrap>{d.parent?.name ?? words.topLevel}</Wrap>, width: '18%' },
    { id: 'head', header: words.columns.head, cell: (d) => (d.head === null ? <Muted>{words.noHead}</Muted> : <PersonCell name={d.head.displayName} />), width: '28%' },
    ...(period === undefined
      ? []
      : [
          {
            id: 'period',
            header: words.columns.period,
            width: '16%',
            cell: (d: WsPeopleDepartment) => <PeriodMenu departmentName={d.name} period={period.of(d.id)} onChange={(next) => period.set(d.id, next)} viewOnly={period.viewOnly} />,
          },
        ]),
    {
      id: 'people',
      header: words.columns.people,
      align: 'end',
      cell: (d) => (
        <Link href={peopleHref(d.id)} variant="standalone">
          {PEOPLE.count(d.peopleCount)}
        </Link>
      ),
    },
  ];
}
