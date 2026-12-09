// A response read-only: each question over what was answered, in the request's question order. Used by the response
// page (the reviewer's own, once the request is closed) and by the results (each reviewer's, for those who may read them).
import type { WsAnswer, WsQuestion } from '@pms/contracts/api';
import { PlainText } from '@pms/ui';
import type { ReactNode } from 'react';
import { FEEDBACK } from '../copy.ts';
import styles from './AnswerList.module.css';

export interface AnswerListProps {
  questions: readonly WsQuestion[];
  answers: readonly WsAnswer[];
}

function AnswerValue({ answer }: { answer: WsAnswer | undefined }): ReactNode {
  if (answer === undefined) return FEEDBACK.results.noAnswer;
  if (answer.rating !== null) return FEEDBACK.results.ratingOf(answer.rating);
  return <PlainText text={answer.text ?? ''} />;
}

export function AnswerList({ questions, answers }: AnswerListProps): ReactNode {
  return (
    <dl className={styles.answers}>
      {questions.map((question) => (
        <div key={question.id} className={styles.answer}>
          <dt className={styles.question}>{question.text}</dt>
          <dd className={styles.value}>
            <AnswerValue answer={answers.find((answer) => answer.questionId === question.id)} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
