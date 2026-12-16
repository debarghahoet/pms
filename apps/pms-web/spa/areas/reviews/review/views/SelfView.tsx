// The self review as read-only text: each question with what was answered, and the grade the person suggested. Nothing here
// writes.
import type { WsReviewDetail } from '@pms/contracts/api';
import { PlainText, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatEventDate } from '../../../../format.ts';
import { GradeChip } from '../../components/chips.tsx';
import { Muted, Note, Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { labelOf, stageIndex, tierOf } from '../../model.ts';

const S = REVIEWS.review.self;

export function SelfView({ detail }: { detail: WsReviewDetail }): ReactNode {
  const { self, cycle } = detail;
  if (self === null) return <Note>{stageIndex(cycle.state) > stageIndex('self_review') ? S.notSentClosed : S.notSent}</Note>;
  const items = cycle.questions.map((question) => {
    const answer = self.answers.find((candidate) => candidate.questionId === question.id);
    const text = question.kind === 'rating' ? (answer?.rating == null ? null : REVIEWS.review.ratingOf(answer.rating)) : (answer?.text ?? null);
    return { id: question.id, term: question.text, value: <PlainText text={text ?? ''} empty={REVIEWS.none} /> };
  });
  return (
    <Stack>
      <Muted as="p">{self.submittedAt === null ? (stageIndex(cycle.state) > stageIndex('self_review') ? S.draftClosed : S.draftNote) : S.sentOn(formatEventDate(self.submittedAt))}</Muted>
      <SummaryList
        emptyValue={REVIEWS.none}
        items={[...items, { id: 'suggested', term: S.suggested, value: <GradeChip label={labelOf(cycle.gradeScale, self.suggestedGrade)} tier={tierOf(cycle.gradeScale, self.suggestedGrade)} /> }]}
      />
    </Stack>
  );
}
