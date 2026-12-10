// The goals of a tab as a table: a real table with a caption and header cells, each row a link that opens the goal in its
// drawer.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { GoalCell, PersonCell, ProgressCell } from '../components/cells.tsx';
import { StagePill, StatusPill } from '../components/chips.tsx';
import { Figure } from '../components/text.tsx';
import { GOALS, type GoalsView } from '../copy.ts';
import { goalsHref, type GoalsSearch, updatedOn } from '../model.ts';
import { columnsFor } from './columns.ts';

type Cells = Record<string, (goal: WsOkrObjectiveSummary) => ReactNode>;

const CELLS: Cells = {
  goal: (goal) => <GoalCell goal={goal} />,
  owner: (goal) => <PersonCell name={goal.owner.displayName} />,
  progress: (goal) => <ProgressCell goal={goal} />,
  status: (goal) => <StatusPill status={goal.status} />,
  stage: (goal) => <StagePill goal={goal} />,
  weight: (goal) => <Figure>{goal.level === 'individual' ? GOALS.values.percent(goal.weight) : GOALS.values.none}</Figure>,
  updated: (goal) => <Figure>{updatedOn(goal.updatedAt)}</Figure>,
};

export function GoalsTable({ view, items, search }: { view: GoalsView; items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  return (
    <DataTable
      flush
      caption={GOALS.tableCaption[view]}
      columns={columnsFor(view).map((column) => ({ ...column, cell: CELLS[column.id] ?? (() => null), ...(column.id === 'goal' ? { title: (goal: WsOkrObjectiveSummary) => goal.title } : {}) }))}
      rows={items}
      rowKey={(goal) => goal.id}
      rowHref={(goal) => goalsHref(search, { objective: goal.id, new: undefined, parent: undefined })}
    />
  );
}
