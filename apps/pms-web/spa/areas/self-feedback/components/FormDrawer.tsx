// The form for self feedback, in a drawer: the person's questions (from API-380, set by an admin), one box each. It answers the open request when there is one
// (`?form=answer`), or gives self feedback unasked (`?form=give`). Every field is checked before sending; a refusal from the API shows
// beside the buttons and keeps what was typed.
import { PILOT_TEXT_MAX, type PilotSelfFeedback, type PilotSfQuestionRef } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { refusedWith, useSubmit } from '../mutations.ts';
import { announceProblems, carryAnswers, fieldError } from './fields.ts';
import styles from './self-feedback.module.css';

/** What is typed or said, by question id. */
type ById<T> = Record<string, T>;

const keyOf = (questions: readonly PilotSfQuestionRef[]): string => questions.map((q) => q.id).join(',');

export interface FormDrawerProps {
  /** The request the person has open, if any: the form answers it. */
  open: PilotSelfFeedback | null;
  /** The questions to answer now, in order (API-380). */
  questions: readonly PilotSfQuestionRef[];
}

export function FormDrawer({ open, questions }: FormDrawerProps): ReactNode {
  const overlay = useSearchOverlay('form');
  const viewOnly = useViewOnly();
  const [answers, setAnswers] = useState<ById<string>>({});
  const [errors, setErrors] = useState<ById<string | undefined>>({});
  // the questions changed under the form (an admin edited them): what was typed goes to the questions that read the same
  const [asked, setAsked] = useState(questions);
  if (asked !== questions && keyOf(asked) !== keyOf(questions)) {
    setAsked(questions);
    setAnswers(carryAnswers(answers, asked, questions));
    setErrors({});
  }
  // `?form=answer` with nothing to answer (it was answered or withdrawn) is the form for self feedback given unasked
  const answering = overlay.value === 'answer' && open !== null;
  const isOpen = overlay.value === 'give' || overlay.value === 'answer';

  const send = useSubmit(() => {
    toast.success(COPY.form.sent, { description: COPY.form.sentNext });
    setAnswers({});
    setErrors({});
    overlay.close();
  });

  const submit = (): void => {
    const found: ById<string | undefined> = {};
    for (const q of questions) {
      const text = (answers[q.id] ?? '').trim();
      if (text === '') found[q.id] = COPY.form.required;
      else if (text.length > PILOT_TEXT_MAX) found[q.id] = COPY.form.tooLong;
    }
    setErrors(found);
    announceProblems(questions.map((q) => found[q.id]));
    if (Object.keys(found).length > 0) return;
    send.mutate({
      ...(answering && open !== null ? { requestId: open.id } : {}),
      answers: questions.map((q) => ({ questionId: q.id, answer: (answers[q.id] ?? '').trim() })),
    });
  };

  const refused = refusedWith(send.error, { request_closed: COPY.form.closed, questions_changed: COPY.form.questionsChanged });
  return (
    <Drawer
      title={answering ? COPY.form.answerTitle : COPY.form.giveTitle}
      description={answering && open !== null && open.requestedBy !== null && open.requestedAt !== null ? COPY.form.answerDescription(open.requestedBy.displayName, open.requestedAt) : COPY.form.giveDescription}
      isOpen={isOpen}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{COPY.form.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={COPY.form.sending} onPress={submit}>
            {COPY.form.send}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {questions.map((q) => (
          <TextArea
            key={q.id}
            label={q.text}
            description={COPY.form.answerHelp}
            value={answers[q.id] ?? ''}
            onChange={(value) => {
              setAnswers((prev) => ({ ...prev, [q.id]: value }));
              setErrors((prev) => ({ ...prev, [q.id]: undefined }));
            }}
            isRequired
            {...fieldError(errors[q.id])}
          />
        ))}
        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}
