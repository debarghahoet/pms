// Return a goal from its drawer, with the note that says what to change. The drawer closes when it is sent.
import { toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useWrite } from '../../../shared/write.ts';
import { Refusal } from '../components/Refusal.tsx';
import { Muted } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { GOAL_READS, returnGoal } from '../queries.ts';
import { ReturnNoteField } from './ReturnNoteField.tsx';
import { FORM_ID, type FormProps, usePending } from './shared.ts';
import { returnNoteError } from './validation.ts';
import styles from './forms.module.css';

export function ReturnForm({ id, onDone, onPending }: FormProps & { id: string }): ReactNode {
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const save = useWrite(returnGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.approvals.returnedToast, { description: GOALS.approvals.returnedBody });
      onDone();
    },
  });
  usePending(save.isPending, onPending);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setTried(true);
    if (returnNoteError(note, true) === undefined) save.mutate({ id, note: note.trim() });
  };
  return (
    <form id={FORM_ID} className={styles.form} noValidate onSubmit={submit}>
      <Muted as="p">{GOALS.approvals.returnBody}</Muted>
      <ReturnNoteField value={note} onChange={setNote} error={returnNoteError(note, tried)} />
      <Refusal error={save.error} />
    </form>
  );
}
