// The People tab: the table of people with their figures, one row each, a row opening that person in a drawer. It is
// its own chunk (a secondary tab), so the first screen, the overview, does not carry the columns.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { type InsightsSearch, insightsHref } from '../../search.ts';
import { NoneInDepartment, NoPeopleYet } from '../NoPeople.tsx';
import { PEOPLE_COLUMNS } from './columns.tsx';

export interface PeopleTabProps {
  /** The people in the order asked for. */
  rows: readonly WsInsightsPerson[];
  search: InsightsSearch;
  /** Add people: offered to an admin who has just started. Left out when nothing can be added (viewing as someone). */
  onAddPeople: (() => void) | undefined;
  onShowAllDepartments: () => void;
}

export function PeopleTab({ rows, search, onAddPeople, onShowAllDepartments }: PeopleTabProps): ReactNode {
  return (
    <DataTable
      caption={INSIGHTS.people.caption}
      columns={PEOPLE_COLUMNS}
      rows={rows}
      rowKey={(row) => row.person.id}
      rowHref={(row) => insightsHref(search, { person: row.person.id, figure: undefined })}
      empty={search.department !== undefined ? <NoneInDepartment onShowAll={onShowAllDepartments} /> : <NoPeopleYet onAdd={onAddPeople} />}
    />
  );
}
