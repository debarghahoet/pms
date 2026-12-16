// The final grade, potential and note: for the manager chain and admins, and for the person once published. Nothing here
// writes.
import type { WsReviewDetail } from '@pms/contracts/api';
import { PlainText, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatEventDate } from '../../../../format.ts';
import { GradeChip } from '../../components/chips.tsx';
import { Muted } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { tierOf, labelOf } from '../../model.ts';

const R = REVIEWS.review.result;

export function ResultView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const scale = detail.cycle.gradeScale;
  const grade = scale.find((candidate) => candidate.key === detail.finalGrade);
  const items = [
    {
      id: 'grade',
      term: detail.viewer.self ? R.yours : R.finalGrade,
      value:
        detail.finalGrade === null ? (
          <Muted>{REVIEWS.noGrade}</Muted>
        ) : (
          <>
            <GradeChip label={labelOf(scale, detail.finalGrade)} tier={tierOf(scale, detail.finalGrade)} />
            {grade === undefined ? null : <Muted as="p">{grade.description}</Muted>}
          </>
        ),
    },
    ...(detail.finalPotential === null ? [] : [{ id: 'potential', term: R.finalPotential, value: REVIEWS.potential[detail.finalPotential] }]),
    ...(detail.calibrationNote === null ? [] : [{ id: 'note', term: R.calibrationNote, value: <PlainText text={detail.calibrationNote} /> }]),
    ...(detail.acknowledgedAt === null
      ? []
      : [{ id: 'acknowledged', term: R.acknowledge.on(formatEventDate(detail.acknowledgedAt)), value: detail.acknowledgementNote === null ? <Muted>{R.acknowledge.noComment}</Muted> : <PlainText text={detail.acknowledgementNote} /> }]),
  ];
  return <SummaryList items={items} emptyValue={REVIEWS.none} />;
}
