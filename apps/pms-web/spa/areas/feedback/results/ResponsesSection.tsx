// Every reviewer by name, for those who may read every response: who answered, who declined and why, and each answer. One card of the
// chart row's height, the reviewers scrolling inside it.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { Card, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { DashRow } from '../../_kit/dash.tsx';
import { AnswerList } from '../common/AnswerList.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import styles from './results.module.css';

type Response = WsFeedbackResults['responses'][number];

/** What a reviewer's row says: the answers, or why there are none. */
function ResponseBody({ response, questions }: { response: Response; questions: WsFeedbackResults['questions'] }): ReactNode {
  if (response.state === 'declined') return <p className={text.muted}>{response.declineReason === null ? FEEDBACK.results.declined : FEEDBACK.results.declinedWhy(response.declineReason)}</p>;
  if (response.state === 'pending') return <p className={text.muted}>{FEEDBACK.results.pending}</p>;
  if (response.withheld) return <p className={text.muted}>{FEEDBACK.results.heldBack}</p>;
  return (
    <>
      <AnswerList questions={questions} answers={response.answers} />
      {response.submittedAt === null ? null : <p className={text.muted}>{FEEDBACK.results.submittedOn(formatDateTime(response.submittedAt))}</p>}
    </>
  );
}

export function ResponsesSection({ data }: { data: WsFeedbackResults }): ReactNode {
  const R = FEEDBACK.results.responses;
  return (
    <DashRow height="chart" columns="1">
      {data.responses.length === 0 ? (
        <EmptyCard heading={R.title} info={R.note} icon="users" message={R.empty} />
      ) : (
        <Card as="section" fixed padding="sm" className="motion-rise" icon="users" heading={R.title} info={R.note}>
          <ul className={styles.questions} role="list">
            {data.responses.map((response) => (
              <li key={response.reviewer.id} className={styles.question}>
                <span className={styles.commentHead}>
                  <span className={styles.author}>{response.reviewer.displayName}</span>
                  <span className={styles.relation}>{FEEDBACK.relationship[response.relationship]}</span>
                  {response.state === 'pending' && data.state !== 'open' ? (
                    <StateChip kind="feedbackRequest" state="closed">
                      {FEEDBACK.status.noAnswer}
                    </StateChip>
                  ) : (
                    <StateChip kind="feedbackReviewer" state={response.state}>
                      {FEEDBACK.status.reviewer[response.state]}
                    </StateChip>
                  )}
                </span>
                <ResponseBody response={response} questions={data.questions} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </DashRow>
  );
}
