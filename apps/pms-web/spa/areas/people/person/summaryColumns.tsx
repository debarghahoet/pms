// The columns of a person's summary row, shared by the page and its skeleton (which is eager, so this stays small).
import type { WsPeopleAdminRow, WsPeoplePerson } from '@pms/contracts/api';
import { Link, SkeletonBar, type SummaryColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../components/StateChips.tsx';
import { PEOPLE } from '../copy.ts';

const bar = (width: `${number}%`): ReactNode => <SkeletonBar width={width} />;

/** The summary row's columns: what everyone may see, then the admin's state and role (a bar where each waits for the admin's read). */
export function summaryColumns(data: WsPeoplePerson | null, admin: WsPeopleAdminRow | null | undefined, hrefOf: (id: string) => string): SummaryColumn[] {
  const words = PEOPLE.details;
  const person = data?.person;
  return [
    { id: 'designation', label: PEOPLE.directory.columns.designation, value: data === null ? bar('60%') : (person?.designation ?? PEOPLE.noDesignation) },
    { id: 'department', label: words.department, value: data === null ? bar('50%') : (person?.department?.name ?? PEOPLE.noDepartment) },
    {
      id: 'manager',
      label: words.manager,
      value: data === null ? bar('55%') : data.manager === null ? PEOPLE.noManager : <Link href={hrefOf(data.manager.id)} variant="standalone">{data.manager.displayName}</Link>,
    },
    { id: 'reports', label: words.reports, value: data === null ? bar('40%') : data.reportCount === 0 ? words.reportsNone : PEOPLE.count(data.reportCount) },
    ...(admin === undefined
      ? []
      : [
          { id: 'state', label: words.state, value: admin === null ? bar('45%') : <StateChip state={admin.state} /> },
          { id: 'role', label: words.role, value: admin === null ? bar('35%') : admin.isAdmin ? words.roles.admin : words.roles.member },
        ]),
  ];
}

