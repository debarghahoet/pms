// The team's reviews in one cycle as a table: the person, whether their self review is in, the assessment's state, the grade
// the manager proposed and what is due. A row opens the review.
import type { WsReviewTeamItem, WsReviewState } from '@pms/contracts/api';
import { DataTable, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { GradeChip } from '../components/chips.tsx';
import { DueText } from '../components/DueText.tsx';
import { Muted } from '../components/layout.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { TEAM_COLUMNS } from '../columns.ts';
import { REVIEWS } from '../copy.ts';
import { reviewHref } from '../model.ts';

function AssessmentChip({ item, state }: { item: WsReviewTeamItem; state: WsReviewState }): ReactNode {
  if (item.managerSubmitted) return <StatusChip tone="positive" icon="check">{REVIEWS.team.assessment.submitted}</StatusChip>;
  if (!item.direct) return <Muted>{REVIEWS.team.assessment.above}</Muted>;
  if (item.canWrite) return <StatusChip tone="warning" icon="half-circle">{REVIEWS.team.assessment.open}</StatusChip>;
  if (state === 'draft' || state === 'self_review') return <StatusChip icon="circle">{REVIEWS.team.assessment.waiting}</StatusChip>;
  return <StatusChip tone="danger" icon="error">{REVIEWS.team.assessment.missed}</StatusChip>;
}

export interface TeamTableProps {
  rows: readonly WsReviewTeamItem[];
  /** The cycle's stage: it decides which due date a row shows and what an unwritten assessment means. */
  state: WsReviewState;
  today: string;
  /** What shows when there are no rows. */
  empty: ReactNode;
}

export function TeamTable({ rows, state, today, empty }: TeamTableProps): ReactNode {
  const cells: Record<string, (row: WsReviewTeamItem) => ReactNode> = {
    person: (row) => <PersonCell name={row.subject.displayName} line={row.direct ? row.subject.designation : REVIEWS.team.skipLevel} />,
    self: (row) => (row.selfSubmitted ? <StatusChip tone="positive" icon="check">{REVIEWS.team.self.submitted}</StatusChip> : <StatusChip icon="circle">{REVIEWS.team.self.waiting}</StatusChip>),
    assessment: (row) => <AssessmentChip item={row} state={state} />,
    grade: (row) => <GradeChip label={row.proposedGrade?.label ?? null} />,
    due: (row) => (state === 'self_review' ? <DueText due={row.selfDueOn} today={today} done={row.selfSubmitted} /> : <DueText due={row.managerDueOn} today={today} done={row.managerSubmitted} />),
  };
  const columns = TEAM_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));
  return <DataTable caption={REVIEWS.team.caption} columns={columns} rows={rows} rowKey={(row) => row.id} rowHref={(row) => reviewHref(row.id)} empty={empty} />;
}
