// The period's released 360 feedback: how many answered, the average rating and the average for each question as a bar.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Note, Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import styles from './context.module.css';
import { Figure, FigureList } from './Figure.tsx';
import { formatNumber } from './figures.ts';

const C = REVIEWS.review.context.feedback;

export function FeedbackCard({ feedback }: { feedback: WsReviewDetail['context']['feedback'] }): ReactNode {
  return (
    <Card headingLevel={2} heading={C.heading}>
      {feedback === null ? (
        <Note>{C.none}</Note>
      ) : (
        <Stack>
          <Muted as="p">{C.summary(feedback.responses, feedback.requests)}</Muted>
          {feedback.averageRating === null ? null : (
            <div className={styles.figure}>
              <span className={styles.big}>{formatNumber(feedback.averageRating / 1000)}</span>
              <Muted>{`${C.average}, ${C.outOf}`}</Muted>
            </div>
          )}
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
    </Card>
  );
}
