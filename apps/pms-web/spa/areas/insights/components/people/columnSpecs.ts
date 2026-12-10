// The people table's columns, without their cells: header, width and alignment. The widths add up to 100, so the
// loading, loaded and empty bodies keep the same boxes. The skeleton (eager) draws the table from these alone; the
// cells, which pull in the chips and the formatting, load with the People tab.
import type { WsInsightsPerson } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { INSIGHTS, type InsightsSort } from '../../copy.ts';

export type PeopleColumnId = 'person' | 'goals' | 'updated' | 'offTrack' | 'atRisk' | 'aligned' | 'target' | 'lastOneOnOne' | 'feedback' | 'review';

type Spec = Pick<DataTableColumn<WsInsightsPerson>, 'header' | 'width' | 'align' | 'sortable'> & { id: PeopleColumnId };

const columns = INSIGHTS.people.columns;

/**
 * Text, dates and chips first, then the numbers, right-aligned and last (ui-standards, Table). A header sorts the table (the
 * address keeps the order), so the order is chosen where it shows.
 */
export const PEOPLE_COLUMN_SPECS: readonly Spec[] = [
  { id: 'person', header: columns.person, width: '17%', sortable: true },
  { id: 'lastOneOnOne', header: columns.lastOneOnOne, width: '9%', sortable: true },
  { id: 'review', header: columns.review, width: '12%', sortable: true },
  { id: 'feedback', header: columns.feedback, width: '15%', align: 'end', sortable: true },
  { id: 'goals', header: columns.goals, width: '6%', align: 'end', sortable: true },
  { id: 'updated', header: columns.updated, width: '8%', align: 'end', sortable: true },
  { id: 'offTrack', header: columns.offTrack, width: '8%', align: 'end', sortable: true },
  { id: 'atRisk', header: columns.atRisk, width: '7%', align: 'end', sortable: true },
  { id: 'aligned', header: columns.aligned, width: '8%', align: 'end', sortable: true },
  { id: 'target', header: columns.target, width: '10%', align: 'end', sortable: true },
];

/** The sort each column's header asks for. */
export const SORT_OF_COLUMN: Readonly<Record<PeopleColumnId, InsightsSort>> = {
  person: 'name',
  lastOneOnOne: 'lastOneOnOne',
  review: 'review',
  feedback: 'given',
  goals: 'goals',
  updated: 'updated',
  offTrack: 'offTrack',
  atRisk: 'atRisk',
  aligned: 'aligned',
  target: 'target',
};

/** The column a sort belongs to, or undefined for a sort no header asks for (feedback received). */
export const columnOfSort = (sort: InsightsSort): PeopleColumnId | undefined => PEOPLE_COLUMN_SPECS.find((spec) => SORT_OF_COLUMN[spec.id] === sort)?.id;

/** The same columns with empty cells: the table while it loads. */
export const PEOPLE_SKELETON_COLUMNS: readonly DataTableColumn<WsInsightsPerson>[] = PEOPLE_COLUMN_SPECS.map((spec) => ({ ...spec, cell: () => null }));
