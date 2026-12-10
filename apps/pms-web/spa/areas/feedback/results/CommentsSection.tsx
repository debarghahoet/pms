// What reviewers wrote, grouped by question, without names: the subject's view of the written answers, in one card of the panel row's
// height. Empty, the card says so in one line and keeps its height.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { Card, EmptyCard, PlainText } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { FEEDBACK } from '../copy.ts';
import styles from './results.module.css';

export function CommentsSection({ data }: { data: WsFeedbackResults }): ReactNode {
  const withComments = data.questions.filter((question) => question.kind === 'text' && data.comments.some((comment) => comment.questionId === question.id));
  const R = FEEDBACK.results.comments;
  return (
    <DashRow height="chart" columns="1">
      {withComments.length === 0 ? (
        <EmptyCard heading={R.title} info={R.note} icon="message" message={R.empty} />
      ) : (
        <Card as="section" fixed padding="sm" className="motion-rise" icon="message" heading={R.title} info={R.note}>
          <ul className={styles.questions} role="list">
            {withComments.map((question) => (
              <li key={question.id} className={styles.question}>
                <p className={styles.questionText}>{question.text}</p>
                <ul className={styles.commentList} role="list">
                  {data.comments
                    .filter((comment) => comment.questionId === question.id)
                    .map((comment, position) => (
                      <li key={position} className={styles.comment}>
                        <span className={styles.commentHead}>
                          <span className={styles.relation}>{FEEDBACK.relationshipGroup[comment.relationship]}</span>
                          {comment.author === null ? null : <span className={styles.author}>{comment.author.displayName}</span>}
                        </span>
                        <PlainText text={comment.text} />
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </DashRow>
  );
}
