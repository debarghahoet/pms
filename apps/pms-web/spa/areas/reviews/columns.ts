// The column heads and widths of the team and cycle tables, shared by the tables and by the skeleton that stands in for them
// (so the skeleton is imported eagerly without the tables).
import type { WsReviewCycleSummary, WsReviewTeamItem } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { REVIEWS } from './copy.ts';

/** A grade of the scale as its table has it (the tab's draft has these fields and more). */
export interface GradeRow {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly band: 'high' | 'medium' | 'low';
  readonly share: number | null;
}

/**
 * The team table's columns. The due date is a column only when the rows' dates differ; when everyone shares one it is said once, above
 * the table (ui-standards 5.4). The skeleton cannot know, so it draws the table without it.
 */
export function teamColumns(showDue: boolean): readonly Omit<DataTableColumn<WsReviewTeamItem>, 'cell'>[] {
  return showDue
    ? [
        { id: 'person', header: REVIEWS.team.columns.person, width: '30%' },
        { id: 'self', header: REVIEWS.team.columns.self, width: '16%' },
        { id: 'assessment', header: REVIEWS.team.columns.assessment, width: '20%' },
        { id: 'grade', header: REVIEWS.team.columns.grade, width: '18%' },
        { id: 'due', header: REVIEWS.team.columns.due, width: '16%' },
      ]
    : [
        { id: 'person', header: REVIEWS.team.columns.person, width: '34%' },
        { id: 'self', header: REVIEWS.team.columns.self, width: '20%' },
        { id: 'assessment', header: REVIEWS.team.columns.assessment, width: '24%' },
        { id: 'grade', header: REVIEWS.team.columns.grade, width: '22%' },
      ];
}

/** The columns with the Due column: the full set, as the shared column-order test reads. */
export const TEAM_COLUMNS = teamColumns(true);

export const CYCLE_COLUMNS: readonly Omit<DataTableColumn<WsReviewCycleSummary>, 'cell'>[] = [
  { id: 'name', header: REVIEWS.cycles.columns.name, width: '24%' },
  { id: 'stage', header: REVIEWS.cycles.columns.stage, width: '16%' },
  { id: 'period', header: REVIEWS.cycles.columns.period, width: '20%' },
  { id: 'due', header: REVIEWS.cycles.columns.due, width: '24%' },
  // the one numeric column is last, with its header at the right
  { id: 'progress', header: REVIEWS.cycles.columns.progress, width: '16%', align: 'end' },
];

export const GRADE_COLUMNS: readonly Omit<DataTableColumn<GradeRow>, 'cell'>[] = [
  { id: 'grade', header: REVIEWS.grades.columns.grade, width: '24%' },
  { id: 'meaning', header: REVIEWS.grades.columns.meaning },
  { id: 'band', header: REVIEWS.grades.columns.band, width: '16%' },
  { id: 'share', header: REVIEWS.grades.columns.share, width: '16%', align: 'end' },
];
