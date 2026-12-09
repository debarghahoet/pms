// The acknowledgement's form: the help, an optional note and the button, with when it is due. Once the acknowledgement is
// made the form stays in its cell, hidden and inert, to keep the card's box (./Acknowledgement.tsx).
import type { RecordFull } from '@pms/contracts/api';
import { Button, TextArea, cx } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';
import { daysBetween, formatDate, istToday } from '../../../format.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import checkins from '../checkins.module.css';
import { ACKNOWLEDGE, EDITOR, MESSAGES } from '../copy.ts';
import { focusField } from '../form.ts';
import { ACK_NOTE_MAX, FIELD_IDS } from '../model.ts';
import styles from './record.module.css';

export interface AckFormProps {
  record: RecordFull;
  pending: boolean;
  /** An admin viewing as the subject: acknowledging is a write, so the button is held and says why. */
  viewOnly: boolean;
  /** Acknowledged: the form is hidden, but its box stays. */
  settled: boolean;
  /** The trimmed note, or an empty string. */
  onSubmit: (note: string) => void;
}

function dueWords(dueOn: string | null, today: string): string | null {
  if (!dueOn) return null;
  return dueOn < today ? ACKNOWLEDGE.overdue(formatDate(dueOn)) : ACKNOWLEDGE.due(formatDate(dueOn), daysBetween(today, dueOn));
}

export function AckForm({ record, pending, viewOnly, settled, onSubmit }: AckFormProps): ReactNode {
  const [today] = useState(istToday);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const due = dueWords(record.ack.dueOn, today);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = note.trim();
    if ([...text].length > ACK_NOTE_MAX) {
      flushSync(() => setNoteError(MESSAGES.noteLong(ACK_NOTE_MAX)));
      focusField(FIELD_IDS.ackNote);
      return;
    }
    setNoteError(null);
    onSubmit(text);
  };

  return (
    <form className={cx(styles.form, settled && styles.settled)} inert={settled} noValidate onSubmit={submit}>
      <p>{ACKNOWLEDGE.help}</p>
      <div className={checkins.row}>
        <Button variant="quiet" aria-expanded={noteOpen} onPress={() => setNoteOpen((open) => !open)}>
          {ACKNOWLEDGE.addNote}
        </Button>
      </div>
      {noteOpen ? (
        <TextArea
          id={FIELD_IDS.ackNote}
          label={ACKNOWLEDGE.noteLabel}
          description={EDITOR.count([...note].length, ACK_NOTE_MAX)}
          value={note}
          onChange={setNote}
          {...(noteError ? { errorMessage: noteError } : {})}
        />
      ) : null}
      <div className={checkins.row}>
        <Button type="submit" variant="primary" isPending={pending} pendingLabel={ACKNOWLEDGE.pending} {...viewOnlyProps(viewOnly)}>
          {ACKNOWLEDGE.button}
        </Button>
        {due ? <span className={checkins.muted}>{due}</span> : null}
      </div>
    </form>
  );
}
