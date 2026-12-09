// Who and when, at the top of a review: the person, their manager, the period, the two due dates and, once it may be seen,
// the final grade.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { GradeChip } from '../components/chips.tsx';
import { REVIEWS } from '../copy.ts';

const R = REVIEWS.review.summary;

export interface ReviewSummaryProps {
  detail: WsReviewDetail;
  today: string;
  /** The final grade is shown to this viewer now. */
  finalVisible: boolean;
}

export function ReviewSummary({ detail, today, finalVisible }: ReviewSummaryProps): ReactNode {
  const { cycle, subject, manager } = detail;
  const dueWords = (date: string | null): string => (date === null ? REVIEWS.noDue : formatDate(date, { today }));
  return (
    <Card headingLevel={2} heading={R.heading}>
      <SummaryList
        items={[
          { term: R.person, value: `${subject.displayName}${subject.designation ? ` · ${subject.designation}` : ''}` },
          { term: R.manager, value: manager?.displayName ?? R.noManager },
          { term: R.period, value: REVIEWS.period(formatDate(cycle.periodFrom, { today }), formatDate(cycle.periodTo, { today })) },
          { term: R.selfDue, value: dueWords(detail.selfDueOn) },
          { term: R.managerDue, value: dueWords(detail.managerDueOn) },
          ...(finalVisible ? [{ term: R.grade, value: <GradeChip label={cycle.gradeScale.find((g) => g.key === detail.finalGrade)?.label ?? detail.finalGrade} /> }] : []),
        ]}
      />
    </Card>
  );
}
