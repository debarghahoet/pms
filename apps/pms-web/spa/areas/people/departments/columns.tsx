import type { PilotCheckin, PilotPeriod, PilotSfDepartmentSet, WsPeopleDepartment } from '@pms/contracts/api';
import { type DataTableColumn, Link } from '@pms/ui';
import { CheckinMenu } from './CheckinMenu.tsx';
import { PeriodMenu } from './PeriodMenu.tsx';
import { SfQuestionsCell } from './SfQuestionsCell.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { Muted, Name, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';

export interface DepartmentColumnsOptions {
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  /** The pilot's default period of each department, with its change; absent in the full product, which has no such column. */
  period?: { of: (departmentId: string) => PilotPeriod | undefined; set: (departmentId: string, period: PilotPeriod) => void; viewOnly: boolean };
  /** The pilot's default check-in cadence of each department (P12), beside the period; absent in the full product. */
  checkin?: { of: (departmentId: string) => PilotCheckin | undefined; set: (departmentId: string, checkin: PilotCheckin) => void; viewOnly: boolean };
  /** The pilot's self feedback questions of each department (decision P10), with the button that opens its drawer; absent in the full product. */
  selfFeedback?: { of: (departmentId: string) => PilotSfDepartmentSet | undefined; open: (departmentId: string) => void };
}

/** The departments table's columns: the name leads and carries the row's link (it opens the department's dialog), and the people are a link to the directory filtered to them, last. */
export function departmentColumns({ peopleHref, period, checkin, selfFeedback }: DepartmentColumnsOptions): DataTableColumn<WsPeopleDepartment>[] {
  const words = PEOPLE.departments;
  return [
    { id: 'name', header: words.columns.name, cell: (d) => <Name>{d.name}</Name>, title: (d) => d.name, width: '16%' },
    { id: 'parent', header: words.columns.parent, cell: (d) => <Wrap>{d.parent?.name ?? words.topLevel}</Wrap>, width: '12%' },
    { id: 'head', header: words.columns.head, cell: (d) => (d.head === null ? <Muted>{words.noHead}</Muted> : <PersonCell name={d.head.displayName} />), width: '18%' },
    ...(period === undefined
      ? []
      : [
          {
            id: 'period',
            header: words.columns.period,
            width: '12%',
            cell: (d: WsPeopleDepartment) => <PeriodMenu departmentName={d.name} period={period.of(d.id)} onChange={(next) => period.set(d.id, next)} viewOnly={period.viewOnly} />,
          },
        ]),
    ...(checkin === undefined
      ? []
      : [
          {
            id: 'checkin',
            header: words.columns.checkin,
            width: '14%',
            cell: (d: WsPeopleDepartment) => <CheckinMenu departmentName={d.name} checkin={checkin.of(d.id)} onChange={(next) => checkin.set(d.id, next)} viewOnly={checkin.viewOnly} />,
          },
        ]),
    ...(selfFeedback === undefined
      ? []
      : [
          {
            id: 'selfFeedback',
            header: words.sfq.column,
            width: '16%',
            cell: (d: WsPeopleDepartment) => <SfQuestionsCell departmentName={d.name} set={selfFeedback.of(d.id)} onOpen={() => selfFeedback.open(d.id)} />,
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
