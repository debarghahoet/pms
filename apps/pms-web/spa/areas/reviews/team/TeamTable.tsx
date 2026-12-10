// The team's reviews in one cycle as a table: the person, whether their self review is in, the assessment's state, the grade
// the manager proposed and what is due. A row opens the review.
import type { WsReviewTeamItem, WsReviewState } from '@pms/contracts/api';
import { DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { GradeTag } from '../components/chips.tsx';
import { DueText } from '../components/DueText.tsx';
import { Muted } from '../components/layout.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { teamColumns } from '../columns.ts';
import { REVIEWS } from '../copy.ts';
import { reviewHref, stepDue } from '../model.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';

function AssessmentChip({ item, state }: { item: WsReviewTeamItem; state: WsReviewState }): ReactNode {
  if (item.managerSubmitted) return <StateChip kind="reviewStep" state="submitted">{REVIEWS.team.assessment.submitted}</StateChip>;
  if (!item.direct) return <Muted>{REVIEWS.team.assessment.above}</Muted>;
  if (item.canWrite) return <StateChip kind="reviewStep" state="open">{REVIEWS.team.assessment.open}</StateChip>;
  if (state === 'draft' || state === 'self_review') return <StateChip kind="reviewStep" state="waiting">{REVIEWS.team.assessment.waiting}</StateChip>;
  return <StateChip kind="reviewStep" state="missed">{REVIEWS.team.assessment.missed}</StateChip>;
}

export interface TeamTableProps {
  rows: readonly WsReviewTeamItem[];
  /** The cycle's stage: it decides which due date a row shows and what an unwritten assessment means. */
  state: WsReviewState;
  today: string;
  /** A Due column, for when the rows' dates differ: a date everyone shares is said once, above the table. */
  showDue: boolean;
  /** What shows when there are no rows. */
  empty: ReactNode;
}

export function TeamTable({ rows, state, today, showDue, empty }: TeamTableProps): ReactNode {
  const cells: Record<string, (row: WsReviewTeamItem) => ReactNode> = {
    person: (row) => <PersonCell name={row.subject.displayName} line={row.direct ? row.subject.designation : REVIEWS.team.skipLevel} />,
    self: (row) => (row.selfSubmitted ? <StateChip kind="reviewStep" state="submitted">{REVIEWS.team.self.submitted}</StateChip> : <StateChip kind="reviewStep" state="waiting">{REVIEWS.team.self.waiting}</StateChip>),
    assessment: (row) => <AssessmentChip item={row} state={state} />,
    grade: (row) => <GradeTag label={row.proposedGrade?.label ?? null} tier={row.proposedGrade?.tier ?? null} />,
    due: (row) => <DueText bare today={today} {...stepDue(row, state)} />,
  };
  const columns = teamColumns(showDue).map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));
  return <DataTable flush caption={REVIEWS.team.caption} columns={columns} rows={rows} rowKey={(row) => row.id} rowHref={(row) => reviewHref(row.id)} empty={empty} />;
}
