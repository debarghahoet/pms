// The manager's assessment as read-only text: what was written, the grade and potential proposed, and the promotion
// recommendation. Nothing here writes.
import type { WsReviewDetail } from '@pms/contracts/api';
import { PlainText, StatusChip, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../../format.ts';
import { GradeChip } from '../../components/chips.tsx';
import { Muted, Note, Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { labelOf, stageIndex, tierOf } from '../../model.ts';

const M = REVIEWS.review.manager;

export function ManagerView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { assessment, cycle, promotion } = detail;
  if (assessment === null) return <Note>{stageIndex(cycle.state) > stageIndex('manager_review') ? M.notWrittenClosed : M.notWritten}</Note>;
  const scale = cycle.gradeScale;
  const items = [
    { id: 'grade', term: M.grade, value: detail.proposedGrade === null ? null : <GradeChip label={labelOf(scale, detail.proposedGrade)} tier={tierOf(scale, detail.proposedGrade)} /> },
    { id: 'potential', term: M.potential, value: detail.proposedPotential === null ? null : REVIEWS.potential[detail.proposedPotential] },
    {
      id: 'promotion',
      term: M.promotion,
      value:
        promotion === null ? null : (
          <Stack gap="tight">
            <StatusChip>{promotion.recommended ? M.recommended : M.notRecommended}</StatusChip>
            {promotion.recommended && promotion.note !== '' ? <PlainText text={promotion.note} /> : null}
          </Stack>
        ),
    },
  ].filter((item) => item.value !== null);
  return (
    <Stack>
      <Muted as="p">{assessment.submittedAt === null ? (stageIndex(cycle.state) > stageIndex('manager_review') ? M.draftClosed : M.draftNote) : M.submittedOn(formatDateTime(assessment.submittedAt))}</Muted>
      <PlainText text={assessment.comments} empty={REVIEWS.none} />
      {items.length === 0 ? null : <SummaryList items={items} />}
    </Stack>
  );
}
