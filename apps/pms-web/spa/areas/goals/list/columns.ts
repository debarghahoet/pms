// The list's columns without their cells: the loaded table adds them, the skeleton leaves them empty, so both stand in the
// same boxes. Eager (the skeleton imports it), so it holds nothing else.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { GOALS, type GoalsView } from '../copy.ts';

export type Column = Omit<DataTableColumn<WsOkrObjectiveSummary>, 'cell'>;

export function columnsFor(view: GoalsView): readonly Column[] {
  const goal: Column = { id: 'goal', header: GOALS.columns.goal, width: view === 'drafts' ? '48%' : '34%' };
  const owner: Column = { id: 'owner', header: GOALS.columns.owner, width: '16%' };
  const progress: Column = { id: 'progress', header: GOALS.columns.progress, width: '18%', align: 'end' };
  const status: Column = { id: 'status', header: GOALS.columns.status, width: '12%' };
  const weight: Column = { id: 'weight', header: GOALS.columns.weight, width: '8%', align: 'end' };
  const updated: Column = { id: 'updated', header: GOALS.columns.updated, width: '12%' };
  if (view === 'drafts') return [goal, { id: 'stage', header: GOALS.columns.stage, width: '22%' }, { ...updated, width: '18%' }, { ...weight, width: '12%' }];
  // text, chip and date columns first; the progress meter and the weight, which compare down the column, at the right end
  if (view === 'mine') return [goal, status, updated, progress, weight];
  if (view === 'team') return [goal, owner, status, updated, progress, weight];
  return [goal, owner, status, updated, progress];
}

/** The approvals list's columns: the goal, who, when, and the two buttons, whose header is hidden. */
export const APPROVAL_COLUMNS = [
  { id: 'goal', header: GOALS.columns.goal, width: '38%' },
  { id: 'owner', header: GOALS.columns.owner, width: '20%' },
  { id: 'submitted', header: GOALS.columns.submitted, width: '16%' },
  { id: 'actions', header: GOALS.columns.actions, width: '26%', align: 'end', hideHeader: true },
] as const satisfies readonly Column[];
