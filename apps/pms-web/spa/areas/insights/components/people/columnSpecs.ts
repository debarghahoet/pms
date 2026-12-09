// The people table's columns, without their cells: header, width and alignment. The widths add up to 100, so the
// loading, loaded and empty bodies keep the same boxes. The skeleton (eager) draws the table from these alone; the
// cells, which pull in the chips and the formatting, load with the People tab.
import type { WsInsightsPerson } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { INSIGHTS } from '../../copy.ts';

export type PeopleColumnId = 'person' | 'goals' | 'updated' | 'offTrack' | 'atRisk' | 'aligned' | 'target' | 'lastOneOnOne' | 'feedback' | 'review';

type Spec = Pick<DataTableColumn<WsInsightsPerson>, 'header' | 'width' | 'align'> & { id: PeopleColumnId };

const columns = INSIGHTS.people.columns;

export const PEOPLE_COLUMN_SPECS: readonly Spec[] = [
  { id: 'person', header: columns.person, width: '21%' },
  { id: 'goals', header: columns.goals, width: '6%', align: 'end' },
  { id: 'updated', header: columns.updated, width: '9%', align: 'end' },
  { id: 'offTrack', header: columns.offTrack, width: '7%', align: 'end' },
  { id: 'atRisk', header: columns.atRisk, width: '6%', align: 'end' },
  { id: 'aligned', header: columns.aligned, width: '8%', align: 'end' },
  { id: 'target', header: columns.target, width: '9%', align: 'end' },
  { id: 'lastOneOnOne', header: columns.lastOneOnOne, width: '11%' },
  { id: 'feedback', header: columns.feedback, width: '10%' },
  { id: 'review', header: columns.review, width: '13%' },
];

/** The same columns with empty cells: the table while it loads. */
export const PEOPLE_SKELETON_COLUMNS: readonly DataTableColumn<WsInsightsPerson>[] = PEOPLE_COLUMN_SPECS.map((spec) => ({ ...spec, cell: () => null }));
