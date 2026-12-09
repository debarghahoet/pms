// What reviewers wrote, grouped by question, without names: the subject's view of the written answers.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { Card, cx, PlainText, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid, PageEmpty, Section } from '../../../shared/layout.tsx';
import { FEEDBACK } from '../copy.ts';
import styles from './results.module.css';

export function CommentsSection({ data }: { data: WsFeedbackResults }): ReactNode {
  const withComments = data.questions.filter((question) => question.kind === 'text' && data.comments.some((comment) => comment.questionId === question.id));
  return (
    <Section title={FEEDBACK.results.comments.title} note={FEEDBACK.results.comments.note}>
      {withComments.length === 0 ? (
        <PageEmpty title={FEEDBACK.results.comments.emptyTitle} level={3}>
          {FEEDBACK.results.comments.empty}
        </PageEmpty>
      ) : (
        <CardGrid columns={2} as="list">
          {withComments.map((question) => (
            <li key={question.id} className={cx('motion-rise', styles.item)}>
              <Card heading={question.text} headingLevel={3}>
                <ul className={styles.commentList} role="list">
                  {data.comments
                    .filter((comment) => comment.questionId === question.id)
                    .map((comment, position) => (
                      <li key={position} className={styles.comment}>
                        <span className={styles.commentHead}>
                          <StatusChip>{FEEDBACK.relationshipGroup[comment.relationship]}</StatusChip>
                          {comment.author === null ? null : <span className={styles.author}>{comment.author.displayName}</span>}
                        </span>
                        <PlainText text={comment.text} />
                      </li>
                    ))}
                </ul>
              </Card>
            </li>
          ))}
        </CardGrid>
      )}
    </Section>
  );
}
