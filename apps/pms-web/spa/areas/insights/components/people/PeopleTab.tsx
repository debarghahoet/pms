// The People tab: the table of people with their figures in a card of the chart row's height, a page of 10 at a time under a header
// that stays put, a row opening that person in a drawer. A column header sorts. It is its own chunk (a secondary tab), so the first
// screen, the overview, does not carry the columns.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { Card, DataTable, Pager } from '@pms/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { DashRow } from '../../../_kit/dash.tsx';
import { INSIGHTS } from '../../copy.ts';
import { type InsightsSearch, insightsHref } from '../../search.ts';
import { NoneInDepartment, NoPeopleYet, NoSearchMatch } from '../NoPeople.tsx';
import { PEOPLE_COLUMNS } from './columns.tsx';
import { columnOfSort, PEOPLE_COLUMN_SPECS, SORT_OF_COLUMN } from './columnSpecs.ts';

/** Rows to a page: with 500 people the card never holds more than this many. */
export const PEOPLE_PAGE = 10;

export interface PeopleTabProps {
  /** The people in the order asked for. */
  rows: readonly WsInsightsPerson[];
  search: InsightsSearch;
  /** A header was pressed: the order the address should ask for. */
  onSort: (change: Pick<InsightsSearch, 'sort' | 'dir'>) => void;
  /** Add people: offered to an admin who has just started. Left out when nothing can be added (viewing as someone). */
  onAddPeople: (() => void) | undefined;
  onShowAllDepartments: () => void;
  /** The search box has words in it: no rows then means "no match", not "no people". */
  searching?: boolean;
  onClearSearch?: () => void;
}

export function PeopleTab({ rows, search, onSort, onAddPeople, onShowAllDepartments, searching = false, onClearSearch }: PeopleTabProps): ReactNode {
  const [start, setStart] = useState(0);
  // a new order or department starts again from the first page
  useEffect(() => setStart(0), [search.sort, search.dir, search.department, rows.length]);
  const sort = search.sort ?? 'name';
  const dir = search.dir ?? 'asc';
  const column = columnOfSort(sort);
  const page = rows.slice(start, start + PEOPLE_PAGE);
  if (rows.length === 0) {
    const none =
      searching && onClearSearch !== undefined ? (
        <NoSearchMatch onClear={onClearSearch} />
      ) : search.department !== undefined ? (
        <NoneInDepartment onShowAll={onShowAllDepartments} />
      ) : (
        <NoPeopleYet onAdd={onAddPeople} />
      );
    return (
      <DashRow height="chart" columns="1" tour="insights.list">
        {none}
      </DashRow>
    );
  }
  return (
    <DashRow height="chart" columns="1" tour="insights.list">
      <Card
        as="section"
        fixed
        className="motion-rise"
        padding="sm"
        icon="chart"
        heading={INSIGHTS.people.cardTitle}
        info={INSIGHTS.people.info}
        {...(rows.length > PEOPLE_PAGE ? { footer: <Pager start={start} pageSize={PEOPLE_PAGE} total={rows.length} onChange={setStart} labels={INSIGHTS.people.pager} /> } : {})}
      >
        <DataTable
          flush
          truncate
          density="regular"
          caption={INSIGHTS.people.caption}
          columns={PEOPLE_COLUMNS}
          rows={page}
          rowKey={(row) => row.person.id}
          rowHref={(row) => insightsHref(search, { person: row.person.id, figure: undefined })}
          {...(column === undefined ? {} : { sort: { id: column, direction: dir === 'asc' ? ('ascending' as const) : ('descending' as const) } })}
          onSort={(id) => {
            const next = PEOPLE_COLUMN_SPECS.find((spec) => spec.id === id);
            if (next === undefined) return;
            const wanted = SORT_OF_COLUMN[next.id];
            onSort({ sort: wanted === 'name' ? undefined : wanted, dir: wanted === sort && dir === 'asc' ? 'desc' : undefined });
          }}
        />
      </Card>
    </DashRow>
  );
}
