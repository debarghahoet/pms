// The row under the agenda that adds a talking point: a field and its button. The text stays until the server has taken it.
import { WS_MEETING_LIMITS } from '@pms/contracts/api';
import { Button, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { useAddTalkingPoint } from '../mutations.ts';
import styles from './meeting.module.css';

export function AgendaComposer({ meetingId }: { meetingId: string }): ReactNode {
  const words = ONE_ON_ONES.agenda;
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(false);
  const add = useAddTalkingPoint(meetingId, {
    onDone: () => {
      setText('');
      setChecked(false);
      toast.success(ONE_ON_ONES.items.pointAdded);
    },
  });
  const trimmed = text.trim();
  const tooLong = trimmed.length > WS_MEETING_LIMITS.itemText;
  const error = !checked ? undefined : trimmed === '' ? words.textRequired : tooLong ? words.textTooLong(WS_MEETING_LIMITS.itemText) : undefined;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setChecked(true);
    if (trimmed === '' || tooLong) return;
    add.mutate(trimmed);
  };
  return (
    <>
      <WriteError message={writeMessage(add.error)} />
      <form className={styles.composer} onSubmit={submit} noValidate>
        <TextField label={words.add} description={words.addHelp} value={text} onChange={setText} isRequired {...(error === undefined ? {} : { errorMessage: error })} />
        <Button type="submit" isPending={add.isPending} pendingLabel={words.adding}>
          {words.addButton}
        </Button>
      </form>
    </>
  );
}
