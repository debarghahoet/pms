// The form for self feedback, in a drawer: the three questions and the four-label scale. It answers the open request when there is one
// (`?form=answer`), or gives self feedback unasked (`?form=give`). Every field is checked before sending; a refusal from the API shows
// beside the buttons and keeps what was typed.
import { PILOT_SELF_FEEDBACK_QUESTIONS, PILOT_TEXT_MAX, type PilotLevel, type PilotSelfFeedback } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { refusedWith, useSubmit } from '../mutations.ts';
import { announceProblems, fieldError } from './fields.ts';
import { LevelField } from './LevelField.tsx';
import styles from './self-feedback.module.css';

type Id = (typeof PILOT_SELF_FEEDBACK_QUESTIONS)[number]['id'];
const EMPTY: Record<Id, string> = { wentWell: '', hard: '', grow: '' };

export interface FormDrawerProps {
  /** The request the person has open, if any: the form answers it. */
  open: PilotSelfFeedback | null;
}

export function FormDrawer({ open }: FormDrawerProps): ReactNode {
  const overlay = useSearchOverlay('form');
  const viewOnly = useViewOnly();
  const [answers, setAnswers] = useState<Record<Id, string>>(EMPTY);
  const [level, setLevel] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Id | 'level', string | undefined>>>({});
  // `?form=answer` with nothing to answer (it was answered or withdrawn) is the form for self feedback given unasked
  const answering = overlay.value === 'answer' && open !== null;
  const isOpen = overlay.value === 'give' || overlay.value === 'answer';

  const send = useSubmit(() => {
    toast.success(COPY.form.sent, { description: COPY.form.sentNext });
    setAnswers(EMPTY);
    setLevel('');
    setErrors({});
    overlay.close();
  });

  const submit = (): void => {
    const found: typeof errors = {};
    for (const q of PILOT_SELF_FEEDBACK_QUESTIONS) {
      const text = answers[q.id].trim();
      if (text === '') found[q.id] = COPY.form.required;
      else if (text.length > PILOT_TEXT_MAX) found[q.id] = COPY.form.tooLong;
    }
    if (level === '') found.level = COPY.form.levelRequired;
    setErrors(found);
    announceProblems([...PILOT_SELF_FEEDBACK_QUESTIONS.map((q) => found[q.id]), found.level]);
    if (Object.keys(found).length > 0) return;
    send.mutate({
      ...(answering && open !== null ? { requestId: open.id } : {}),
      answers: { wentWell: answers.wentWell.trim(), hard: answers.hard.trim(), grow: answers.grow.trim() },
      level: Number(level) as PilotLevel,
    });
  };

  const refused = refusedWith(send.error, { request_closed: COPY.form.closed });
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
        {PILOT_SELF_FEEDBACK_QUESTIONS.map((q) => (
          <TextArea
            key={q.id}
            label={q.text}
            description={COPY.form.answerHelp}
            value={answers[q.id]}
            onChange={(value) => {
              setAnswers((prev) => ({ ...prev, [q.id]: value }));
              setErrors((prev) => ({ ...prev, [q.id]: undefined }));
            }}
            isRequired
            {...fieldError(errors[q.id])}
          />
        ))}
        <LevelField
          label={COPY.form.level}
          value={level}
          onChange={(value) => {
            setLevel(value);
            setErrors((prev) => ({ ...prev, level: undefined }));
          }}
          errorMessage={errors.level}
        />
        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}
