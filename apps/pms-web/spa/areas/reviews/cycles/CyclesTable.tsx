// Every cycle as a table, a row opening its drawer: its stage, its period, how far the stage has got and the due dates.
import type { WsReviewCycleSummary } from '@pms/contracts/api';
import { DataTable, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { StageChip } from '../components/chips.tsx';
import { CYCLE_COLUMNS } from '../columns.ts';
import { REVIEWS } from '../copy.ts';
import { percentOf } from '../model.ts';

/** The count a cycle's stage is waiting on: self reviews while they are being written, and so on. A closed cycle's is the reviews it published (those acknowledged are among them). */
function stageProgress({ counts, state }: WsReviewCycleSummary): { done: number; total: number } {
  const done = state === 'draft' || state === 'self_review' ? counts.selfSubmitted : state === 'manager_review' ? counts.managerSubmitted : state === 'calibration' ? counts.graded : state === 'published' ? counts.acknowledged : counts.published;
  return { done, total: counts.total };
}

export interface CyclesTableProps {
  rows: readonly WsReviewCycleSummary[];
  today: string;
  /** The address of a cycle's drawer. */
  hrefOf: (id: string) => string;
}

export function CyclesTable({ rows, today, hrefOf }: CyclesTableProps): ReactNode {
  const day = (date: string | null): string | null => (date === null ? null : formatDate(date, { dense: true, today }));
  const cells: Record<string, (row: WsReviewCycleSummary) => ReactNode> = {
    name: (row) => row.name,
    stage: (row) => <StageChip state={row.state} />,
    period: (row) => REVIEWS.period(formatDate(row.periodFrom, { dense: true, today }), formatDate(row.periodTo, { dense: true, today })),
    progress: (row) => {
      const { done, total } = stageProgress(row);
      return <ProgressBar label={row.name} hideLabel size="sm" value={percentOf(done, total)} valueText={REVIEWS.cycles.progress(done, total)} />;
    },
    due: (row) => REVIEWS.cycles.dues(day(row.selfDueOn), day(row.managerDueOn)),
  };
  const columns = CYCLE_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));
  return <DataTable flush caption={REVIEWS.cycles.caption} columns={columns} rows={rows} rowKey={(row) => row.id} rowHref={(row) => hrefOf(row.id)} />;
}
