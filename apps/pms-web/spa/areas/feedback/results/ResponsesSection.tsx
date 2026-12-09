// Every reviewer by name, for those who may read every response: who answered, who declined and why, and each answer.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { Card, cx, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { CardGrid, PageEmpty, Section } from '../../../shared/layout.tsx';
import { AnswerList } from '../common/AnswerList.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import styles from './results.module.css';

type Response = WsFeedbackResults['responses'][number];

/** What a reviewer's card says: the answers, or why there are none. */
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
  return (
    <Section title={FEEDBACK.results.responses.title} note={FEEDBACK.results.responses.note}>
      {data.responses.length === 0 ? (
        <PageEmpty title={FEEDBACK.results.responses.emptyTitle} level={3}>
          {FEEDBACK.results.responses.empty}
        </PageEmpty>
      ) : (
        <CardGrid columns={2} as="list">
          {data.responses.map((response) => (
            <li key={response.reviewer.id} className={cx('motion-rise', styles.item)}>
              <Card
                heading={response.reviewer.displayName}
                headingLevel={3}
                description={FEEDBACK.relationship[response.relationship]}
                actions={
                  <StatusChip tone={response.state === 'submitted' ? 'positive' : 'neutral'} icon={response.state === 'submitted' ? 'check' : 'dash'}>
                    {FEEDBACK.status.reviewer[response.state]}
                  </StatusChip>
                }
              >
                <ResponseBody response={response} questions={data.questions} />
              </Card>
            </li>
          ))}
        </CardGrid>
      )}
    </Section>
  );
}
