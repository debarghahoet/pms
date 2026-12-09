// What is already known about a review, above the calibration form: the grade the person suggested, the manager's proposed
// grade and potential, the promotion recommendation, the manager's comments and the period's goal progress. The skeleton
// bars stand where the words will be until the review's own read arrives.
import type { WsGrade, WsReviewDetail } from '@pms/contracts/api';
import { PlainText, ProgressBar, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { GradeChip } from '../components/chips.tsx';
import { DrawerSection } from '../components/fields.tsx';
import { Note, Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { tierOf, labelOf } from '../model.ts';

const D = REVIEWS.calibration.drawer;

const gradeChip = (scale: readonly WsGrade[], key: string | null): ReactNode => <GradeChip label={labelOf(scale, key)} tier={tierOf(scale, key)} />;

export function CalibrateSummary({ detail, scale }: { detail: WsReviewDetail | undefined; scale: readonly WsGrade[] }): ReactNode {
  const promotion = detail?.promotion;
  return (
    <Stack gap="section">
      <SummaryList
        items={[
          { term: D.suggested, value: detail ? (detail.self ? gradeChip(scale, detail.self.suggestedGrade) : D.selfNone) : <SkeletonBar width="40%" /> },
          { term: D.proposed, value: detail ? gradeChip(scale, detail.proposedGrade) : <SkeletonBar width="40%" /> },
          { term: D.proposedPotential, value: detail ? (detail.proposedPotential ? REVIEWS.potential[detail.proposedPotential] : REVIEWS.none) : <SkeletonBar width="30%" /> },
          { term: D.promotion, value: detail ? (promotion?.recommended ? (promotion.note === '' ? REVIEWS.calibration.table.recommended : promotion.note) : REVIEWS.none) : <SkeletonBar width="50%" /> },
        ]}
      />
      <DrawerSection title={D.manager}>
        {detail ? detail.assessment ? <PlainText text={detail.assessment.comments} variant="compact" /> : <Note>{D.managerNone}</Note> : <SkeletonBar width="80%" />}
      </DrawerSection>
      <DrawerSection title={D.goals}>
        {detail ? (
          detail.context.goals.averageProgress === null ? (
            <Note>{D.goalsNone}</Note>
          ) : (
            <ProgressBar label={REVIEWS.review.context.goals.average} value={detail.context.goals.averageProgress} />
          )
        ) : (
          <SkeletonBar width="60%" />
        )}
      </DrawerSection>
    </Stack>
  );
}
