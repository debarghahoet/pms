// The response form (rule 17: long writing gets a page of its own): a reviewer answers the request's questions, submits,
// and may come back to change the answers until the request is closed. Or declines, with a reason. The questions come one at a
// time (the kit's FormSteps), the step list ticking each once it has an answer, so the person always sees what is left.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { Button, type FormError, FormShell, FormSteps, InlineMessage, toast } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { STEP_LABELS, useSteps } from '../../_kit/useSteps.ts';
import { DeclineDialog } from '../common/DeclineDialog.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { useSubmitAnswers } from '../mutations.ts';
import { answersOf, type Draft, draftOf, fieldId, isAnswered, problemsOf } from './answers.ts';
import { QuestionField } from './QuestionField.tsx';

export function ResponseForm({ detail, mine }: { detail: WsFeedbackDetail; mine: NonNullable<WsFeedbackDetail['mine']> }): ReactNode {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(() => draftOf(mine.answers));
  const [errors, setErrors] = useState<FormError[]>([]);
  const [declining, setDeclining] = useState(false);
  const editing = mine.state === 'submitted';
  const toGive = (): void => void navigate({ to: '/feedback', search: { tab: 'give' } });

  const send = useSubmitAnswers(detail.id, () => {
    toast.success(editing ? FEEDBACK.respond.updated : FEEDBACK.respond.submitted, editing ? {} : { description: FEEDBACK.respond.submittedNext });
    toGive();
  });

  const validate = (): FormError[] => {
    const found = problemsOf(detail.questions, draft);
    setErrors(found);
    return found;
  };

  const refused = writeMessage(send.error);
  const name = detail.subject.displayName;
  const steps = useSteps(
    detail.questions.map((question, index) => ({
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
          onRating={(rating) => setDraft((prev) => ({ ...prev, ratings: { ...prev.ratings, [question.id]: rating } }))}
          onText={(value) => setDraft((prev) => ({ ...prev, texts: { ...prev.texts, [question.id]: value } }))}
        />
      ),
    })),
    validate,
    () => send.mutateAsync({ answers: answersOf(detail.questions, draft) }),
  );
  return (
    <>
      <FormShell
        variant="submit-only"
        errors={errors}
        {...steps.shell}
        submitLabel={editing ? FEEDBACK.respond.update : FEEDBACK.respond.submit}
        pendingLabel={editing ? FEEDBACK.respond.updating : FEEDBACK.respond.submitting}
        hint={FEEDBACK.respond.hint}
        visibleTo={<p className={text.note}>{detail.anonymity === 'anonymous' ? FEEDBACK.respond.visibleAnonymous(name) : FEEDBACK.respond.visibleNamed(name)}</p>}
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
        <FormSteps aria-label={FEEDBACK.respond.stepsLabel} steps={steps.steps} current={steps.current} onCurrentChange={steps.onCurrentChange} labels={STEP_LABELS} />
      </FormShell>
      <DeclineDialog requestId={detail.id} isOpen={declining} onOpenChange={setDeclining} onDone={toGive} />
    </>
  );
}
