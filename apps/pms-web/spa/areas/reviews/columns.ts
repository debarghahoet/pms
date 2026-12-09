// The column heads and widths of the team and cycle tables, shared by the tables and by the skeleton that stands in for them
// (so the skeleton is imported eagerly without the tables).
import type { WsReviewCycleSummary, WsReviewTeamItem } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { REVIEWS } from './copy.ts';

export const TEAM_COLUMNS: readonly Omit<DataTableColumn<WsReviewTeamItem>, 'cell'>[] = [
  { id: 'person', header: REVIEWS.team.columns.person, width: '30%' },
  { id: 'self', header: REVIEWS.team.columns.self, width: '16%' },
  { id: 'assessment', header: REVIEWS.team.columns.assessment, width: '20%' },
  { id: 'grade', header: REVIEWS.team.columns.grade, width: '18%' },
  { id: 'due', header: REVIEWS.team.columns.due, width: '16%' },
];

export const CYCLE_COLUMNS: readonly Omit<DataTableColumn<WsReviewCycleSummary>, 'cell'>[] = [
  { id: 'name', header: REVIEWS.cycles.columns.name, width: '28%' },
  { id: 'stage', header: REVIEWS.cycles.columns.stage, width: '16%' },
  { id: 'period', header: REVIEWS.cycles.columns.period, width: '20%' },
  { id: 'progress', header: REVIEWS.cycles.columns.progress, width: '20%' },
  { id: 'due', header: REVIEWS.cycles.columns.due, width: '16%' },
];
