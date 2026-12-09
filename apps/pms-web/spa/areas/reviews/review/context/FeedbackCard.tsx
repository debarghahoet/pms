// The period's released 360 feedback: how many answered, the average rating and the average for each question as a bar.
import type { WsReviewDetail } from '@pms/contracts/api';
import { ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { ContextBlock } from './ContextBlock.tsx';
import { Figure, FigureList } from './Figure.tsx';
import { formatNumber } from './figures.ts';

const C = REVIEWS.review.context.feedback;

export function FeedbackCard({ feedback }: { feedback: WsReviewDetail['context']['feedback'] }): ReactNode {
  return (
    <ContextBlock name={C.heading} value={feedback === null ? undefined : feedback.averageRating === null ? C.summary(feedback.responses, feedback.requests) : `${formatNumber(feedback.averageRating / 1000)} ${C.outOf}`}>
      {feedback === null ? null : (
        <Stack>
          {feedback.averageRating === null ? null : <Muted as="p">{C.summary(feedback.responses, feedback.requests)}</Muted>}
          <FigureList>
            {feedback.byQuestion.map((question) => (
              <Figure
                key={question.text}
                name={question.text}
                bar={<ProgressBar label={question.text} hideLabel size="sm" value={(question.average / 5000) * 100} valueText={formatNumber(question.average / 1000)} />}
              />
            ))}
          </FigureList>
        </Stack>
      )}
    </ContextBlock>
  );
}
