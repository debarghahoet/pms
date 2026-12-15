// The response form, inside the response drawer (`?respond=`): a reviewer answers the request's questions, submits, and may come back to
// change the answers until the request is closed. Or declines, with a reason. A short request is one part; a long one comes a question at
// a time (the kit's FormSteps), the step list ticking each once it has an answer, so the person always sees what is left.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { Button, type FormError, FormShell, InlineMessage, toast } from '@pms/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { oneStepIfShort, StepBody } from '../../_kit/StepBody.tsx';
import { useSteps } from '../../_kit/useSteps.ts';
import { DeclineDialog } from '../common/DeclineDialog.tsx';
import text from '../common/text.module.css';
import { dueText } from '../common/dates.ts';
import { FEEDBACK } from '../copy.ts';
import { useSubmitAnswers } from '../mutations.ts';
import { answersOf, type Draft, draftOf, fieldId, isAnswered, problemsOf } from './answers.ts';
import { rememberSteps } from './formShape.ts';
import { QuestionField } from './QuestionField.tsx';
import styles from './respond.module.css';

export interface ResponseFormProps {
  detail: WsFeedbackDetail;
  mine: NonNullable<WsFeedbackDetail['mine']>;
  /** The answers were sent, or the request declined, and the lists are read again: leave the drawer. */
  onDone: () => void;
  /** What was typed and not sent, from an earlier opening of this request: the form starts from it, not from the saved answers. */
  typed: Draft | null;
  /** Each change to the answers, so a close does not lose them (the drawer's owner keeps them until they are sent). */
  onTyped: (draft: Draft) => void;
}

export function ResponseForm({ detail, mine, onDone, typed, onTyped }: ResponseFormProps): ReactNode {
  const [draft, setDraft] = useState<Draft>(() => typed ?? draftOf(mine.answers));
  const latest = useRef(draft);
  const change = (update: (prev: Draft) => Draft): void => {
    latest.current = update(latest.current);
    setDraft(latest.current);
    onTyped(latest.current);
  };
  const [errors, setErrors] = useState<FormError[]>([]);
  const [declining, setDeclining] = useState(false);
  const editing = mine.state === 'submitted';

  const send = useSubmitAnswers(detail.id, () => {
    toast.success(editing ? FEEDBACK.respond.updated : FEEDBACK.respond.submitted, editing ? {} : { description: FEEDBACK.respond.submittedNext });
    onDone();
  });

  const validate = (): FormError[] => {
    const found = problemsOf(detail.questions, draft);
    setErrors(found);
    return found;
  };

  const refused = writeMessage(send.error);
  const name = detail.subject.displayName;
  const parts = detail.questions.map((question, index) => ({
    id: question.id,
    label: FEEDBACK.respond.part(index + 1),
    done: isAnswered(question, draft),
    owns: (id: string) => id === fieldId(question.id),
    content: (
      <QuestionField
        question={question}
        rating={draft.ratings[question.id] ?? null}
        text={draft.texts[question.id] ?? ''}
        error={errors.find((entry) => entry.fieldId === fieldId(question.id))?.message}
        onRating={(rating) => change((prev) => ({ ...prev, ratings: { ...prev.ratings, [question.id]: rating } }))}
        onText={(value) => change((prev) => ({ ...prev, texts: { ...prev.texts, [question.id]: value } }))}
      />
    ),
  }));
  const steps = useSteps(oneStepIfShort(parts, 'fields'), validate, () => send.mutateAsync({ answers: answersOf(detail.questions, draft) }));
  // the next loading state draws the footer this one has
  const stepped = steps.steps.length > 1;
  useEffect(() => rememberSteps(stepped), [stepped]);
  return (
    <>
      <FormShell
        layout="drawer"
        label={FEEDBACK.respond.titleLoading}
        variant="submit-only"
        errors={errors}
        {...steps.shell}
        submitLabel={editing ? FEEDBACK.respond.update : FEEDBACK.respond.submit}
        pendingLabel={editing ? FEEDBACK.respond.updating : FEEDBACK.respond.submitting}
        hint={FEEDBACK.respond.hint}
        visibleTo={
          <div className={styles.intro}>
            <p className={styles.who}>{FEEDBACK.respond.heading(name, detail.kind === 'request' ? dueText(detail.dueOn) : null)}</p>
            <p className={text.note}>{detail.anonymity === 'anonymous' ? FEEDBACK.respond.visibleAnonymous(name) : FEEDBACK.respond.visibleNamed(name)}</p>
          </div>
        }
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
        <StepBody steps={steps} label={FEEDBACK.respond.stepsLabel} labels={FEEDBACK.respond.steps} />
      </FormShell>
      <DeclineDialog requestId={detail.id} isOpen={declining} onOpenChange={setDeclining} onDone={onDone} />
    </>
  );
}
