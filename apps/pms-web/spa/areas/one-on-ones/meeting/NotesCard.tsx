// One person's note of one kind on a meeting. The shared card also shows what the other person wrote; the private card
// never shows anyone's but the signed-in person's own. While an administrator views as someone, a private note is not
// even asked for, and the card says so.
import { WS_MEETING_LIMITS, type WsMeetingNote } from '@pms/contracts/api';
import { Button, Card, InlineMessage, PlainText, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatDateTime } from '../../../format.ts';
import { writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import type { Meeting, Side } from '../model.ts';
import { useSaveNote } from '../mutations.ts';
import styles from './meeting.module.css';

export interface NotesCardProps {
  meeting: Meeting;
  side: Side;
  /** An administrator is viewing as someone: nothing can be changed. */
  viewOnly: boolean;
  visibility: 'shared' | 'private';
  notes: readonly WsMeetingNote[];
}

export function NotesCard({ meeting, side, viewOnly, visibility, notes }: NotesCardProps): ReactNode {
  const words = ONE_ON_ONES.notes;
  const isPrivate = visibility === 'private';
  const mine = notes.find((note) => note.authorId === side.me && note.visibility === visibility);
  const theirs = isPrivate ? [] : notes.filter((note) => note.visibility === 'shared' && note.authorId !== side.me);
  const editable = meeting.state !== 'cancelled' && !viewOnly;
  const saved = mine?.body ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved;
  const dirty = draft !== null && draft.trim() !== saved;
  const tooLong = text.trim().length > WS_MEETING_LIMITS.noteBody;

  const save = useSaveNote(meeting.id, visibility, {
    onDone: (_answer, body) => {
      setDraft(null);
      toast.success(body === '' ? words.clearedToast : words.savedToast);
    },
  });
  const statusId = `notes-status-${visibility}`;

  return (
    <Card heading={isPrivate ? words.privateTitle : words.sharedTitle} description={isPrivate ? words.privateHelp : words.sharedHelp} className="motion-rise">
      <div className={styles.body}>
        {isPrivate && viewOnly ? (
          <InlineMessage variant="locked">{ONE_ON_ONES.meeting.privateHidden}</InlineMessage>
        ) : editable ? (
          <>
            <TextArea
              label={isPrivate ? words.yoursPrivate : words.yours}
              value={text}
              onChange={setDraft}
              {...(tooLong ? { errorMessage: words.tooLong(WS_MEETING_LIMITS.noteBody) } : {})}
            />
            <div className={styles.noteSave}>
              <Button
                isPending={save.isPending}
                pendingLabel={words.saving}
                {...(dirty && !tooLong ? {} : { disabledReasonId: statusId })}
                onPress={() => save.mutate(text.trim())}
              >
                {words.save}
              </Button>
              <span id={statusId} className={layout.muted}>
                {tooLong ? words.fixFirst : dirty ? words.unsaved : words.saved}
              </span>
            </div>
            <WriteError message={writeMessage(save.error)} />
          </>
        ) : mine ? (
          <PlainText text={mine.body} />
        ) : (
          <p className={layout.muted}>{meeting.state === 'cancelled' ? words.readOnly : words.none}</p>
        )}
        {theirs.map((note) => (
          <div key={note.id} className={styles.theirs}>
            <p className={layout.name}>{words.theirs(side.name(note.authorId))}</p>
            <PlainText text={note.body} />
            <p className={layout.muted}>{words.updated(formatDateTime(note.updatedAt))}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
