// The response form (rule 17: long writing gets a page of its own): a reviewer answers the request's questions, submits,
// and may come back to change the answers until the request is closed. Or declines, with a reason. Under view-as it is
// not a form at all: what the viewed person wrote is never shown.
import type { WsAnswer, WsFeedbackDetail } from '@pms/contracts/api';
import { WS_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { Button, type FormError, FormShell, InlineMessage, PlainText, Radio, RadioGroup, TextArea, toast } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { Outlined, SectionOutline } from '../_kit/parts.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { FEEDBACK } from './copy.ts';
import { DeclineDialog } from './decline.tsx';
import styles from './feedback.module.css';
import { dueText, fieldError, RequestStateChip } from './parts.tsx';

const respondApi = getRouteApi('/signed-in/feedback/respond/$id');
const TEXT_MAX = 4000;
const RATINGS = [1, 2, 3, 4, 5] as const;
const fieldId = (questionId: string): string => `q-${questionId}`;

export function RespondPage(): ReactNode {
  const { data, outOfDate } = respondApi.useLoaderData();
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  const toList = () => void navigate({ to: '/feedback' });
  const back = { href: '/feedback?tab=give', label: FEEDBACK.respond.back };

  if (data === null) {
    return (
      <Page title={FEEDBACK.respond.titleLoading} width="measure" back={back}>
        <PageError>{FEEDBACK.respond.failed}</PageError>
      </Page>
    );
  }
  const title = FEEDBACK.respond.title(data.subject.displayName);
  const header = { title, back, status: <RequestStateChip state={data.state} />, meta: data.kind === 'request' ? FEEDBACK.respond.dueOn(dueText(data.dueOn)) : undefined };

  if (data.mine === null) {
    return (
      <Page width="measure" {...header}>
        <PageEmpty title={FEEDBACK.respond.notReviewer.title} action={<Button variant="primary" onPress={toList}>{FEEDBACK.respond.notReviewer.action}</Button>}>
          {FEEDBACK.respond.notReviewer.body}
        </PageEmpty>
      </Page>
    );
  }
  const writing = !viewOnly && !data.mine.withheld && data.state === 'open';
  // writing has the outline beside it, so its page is the wide one; reading is at the measure
  return (
    <Page width={writing ? 'wide' : 'measure'} {...header}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {viewOnly || data.mine.withheld ? (
        <InlineMessage variant="info">{FEEDBACK.respond.viewOnly}</InlineMessage>
      ) : data.state !== 'open' ? (
        <>
          <PageEmpty title={FEEDBACK.respond.closed.title} action={<Button variant="primary" onPress={toList}>{FEEDBACK.respond.closed.action}</Button>}>
            {FEEDBACK.respond.closed.body}
          </PageEmpty>
          <Answers detail={data} answers={data.mine.answers} />
        </>
      ) : (
        <ResponseForm detail={data} mine={data.mine} />
      )}
    </Page>
  );
}

/** A response read-only: each question and what was answered. */
function Answers({ detail, answers }: { detail: WsFeedbackDetail; answers: readonly WsAnswer[] }): ReactNode {
  if (answers.length === 0) return <p className={styles.muted}>{FEEDBACK.respond.noAnswers}</p>;
  return (
    <dl className={styles.answers}>
      {detail.questions.map((question) => {
        const answer = answers.find((a) => a.questionId === question.id);
        return (
          <div key={question.id} className={styles.answer}>
            <dt className={styles.answerQuestion}>{question.text}</dt>
            <dd className={styles.answerValue}>
              {answer === undefined ? FEEDBACK.results.noAnswer : answer.rating !== null ? FEEDBACK.results.ratingOf(answer.rating) : <PlainText text={answer.text ?? ''} />}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ResponseForm({ detail, mine }: { detail: WsFeedbackDetail; mine: NonNullable<WsFeedbackDetail['mine']> }): ReactNode {
  const navigate = useNavigate();
  const [ratings, setRatings] = useState<Record<string, number | null>>(() => Object.fromEntries(mine.answers.map((answer) => [answer.questionId, answer.rating])));
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(mine.answers.map((answer) => [answer.questionId, answer.text ?? ''])));
  const [errors, setErrors] = useState<FormError[]>([]);
  const [declining, setDeclining] = useState(false);
  const editing = mine.state === 'submitted';

  const send = useWrite(
    (api, body: { answers: WsAnswer[] }, key) => api.request(WS_FEEDBACK_ENDPOINTS['API-264'], { params: { id: detail.id }, body, idempotencyKey: key }).then((answer) => answer.data),
    {
      invalidates: [['feedback'], ['home']],
      onDone: () => {
        toast.success(editing ? FEEDBACK.respond.updated : FEEDBACK.respond.submitted, editing ? {} : { description: FEEDBACK.respond.submittedNext });
        void navigate({ to: '/feedback', search: { tab: 'give' } });
      },
    },
  );

  const validate = (): FormError[] => {
    const found: FormError[] = [];
    for (const question of detail.questions) {
      if (question.kind === 'rating') {
        if (question.required && (ratings[question.id] ?? null) === null) found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.ratingRequired });
      } else {
        const text = (texts[question.id] ?? '').trim();
        if (question.required && text === '') found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.textRequired });
        else if (text.length > TEXT_MAX) found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.textTooLong });
      }
    }
    setErrors(found);
    return found;
  };

  const answers = (): WsAnswer[] =>
    detail.questions.flatMap((question): WsAnswer[] => {
      if (question.kind === 'rating') {
        const rating = ratings[question.id] ?? null;
        return rating === null ? [] : [{ questionId: question.id, rating, text: null }];
      }
      const text = (texts[question.id] ?? '').trim();
      return text === '' ? [] : [{ questionId: question.id, rating: null, text }];
    });

  const refused = writeMessage(send.error);
  const name = detail.subject.displayName;
  // the outline: each question, ticked once it has an answer, so the person always sees what is left
  const outline = detail.questions.map((question) => ({
    id: fieldId(question.id),
    label: question.text,
    done: question.kind === 'rating' ? (ratings[question.id] ?? null) !== null : (texts[question.id] ?? '').trim() !== '',
  }));
  return (
    <Outlined outline={<SectionOutline label={FEEDBACK.respond.outlineLabel} items={outline} progress={FEEDBACK.respond.outlineProgress} status={FEEDBACK.respond.outlineStatus} />}>
      <FormShell
        variant="submit-only"
        errors={errors}
        validate={validate}
        onSubmit={() => send.mutateAsync({ answers: answers() })}
        submitLabel={editing ? FEEDBACK.respond.update : FEEDBACK.respond.submit}
        pendingLabel={editing ? FEEDBACK.respond.updating : FEEDBACK.respond.submitting}
        hint={FEEDBACK.respond.hint}
        visibleTo={<p className={styles.note}>{detail.anonymity === 'anonymous' ? FEEDBACK.respond.visibleAnonymous(name) : FEEDBACK.respond.visibleNamed(name)}</p>}
        end={
          mine.state !== 'pending' ? undefined : (
            <Button variant="quiet" onPress={() => setDeclining(true)}>
              {FEEDBACK.respond.decline}
            </Button>
          )
        }
      >
        {editing || mine.state === 'declined' ? <InlineMessage variant="info">{editing ? FEEDBACK.respond.editing : FEEDBACK.respond.declinedBefore}</InlineMessage> : null}
        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
        {detail.questions.map((question) => {
          const error = errors.find((entry) => entry.fieldId === fieldId(question.id))?.message;
          const label = question.required ? question.text : `${question.text}${FEEDBACK.respond.optional}`;
          return question.kind === 'rating' ? (
            <RadioGroup
              key={question.id}
              id={fieldId(question.id)}
              label={label}
              description={FEEDBACK.respond.ratingHelp}
              value={ratings[question.id] === null || ratings[question.id] === undefined ? null : String(ratings[question.id])}
              onChange={(value) => setRatings((prev) => ({ ...prev, [question.id]: Number(value) }))}
              {...fieldError(error)}
            >
              {RATINGS.map((rating) => (
                <Radio key={rating} value={String(rating)}>
                  {String(rating)}
                </Radio>
              ))}
            </RadioGroup>
          ) : (
            <TextArea
              key={question.id}
              id={fieldId(question.id)}
              label={label}
              value={texts[question.id] ?? ''}
              onChange={(value) => setTexts((prev) => ({ ...prev, [question.id]: value }))}
              {...fieldError(error)}
            />
          );
        })}
      </FormShell>
      <DeclineDialog requestId={detail.id} isOpen={declining} onOpenChange={setDeclining} onDone={() => void navigate({ to: '/feedback', search: { tab: 'give' } })} />
    </Outlined>
  );
}

