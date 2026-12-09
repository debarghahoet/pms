// The drawer for feedback given without being asked. It is tied to `?new=feedback`, so a link opens it and Back closes
// it. Both fields are checked before sending, and a refusal from the API shows beside the button, keeping what was typed.
import { WS_FEEDBACK_NOTE_MAX } from '@pms/contracts/api';
import { Button, Checkbox, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { announceProblems, fieldError } from '../common/fields.ts';
import { FEEDBACK } from '../copy.ts';
import { useGiveFeedback } from '../mutations.ts';
import styles from './compose.module.css';

export function GiveDrawer(): ReactNode {
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const [to, setTo] = useState<PickedPerson | null>(null);
  const [note, setNote] = useState('');
  const [share, setShare] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'to' | 'note', string | undefined>>>({});

  const send = useGiveFeedback(() => {
    toast.success(FEEDBACK.give.sent(to?.displayName ?? ''), { description: FEEDBACK.give.sentNext });
    setTo(null);
    setNote('');
    setShare(false);
    overlay.close();
  });

  const submit = (): void => {
    const found: typeof errors = {};
    if (to === null) found.to = FEEDBACK.give.toRequired;
    if (note.trim() === '') found.note = FEEDBACK.give.noteRequired;
    else if (note.trim().length > WS_FEEDBACK_NOTE_MAX) found.note = FEEDBACK.give.noteTooLong;
    setErrors(found);
    announceProblems([found.to, found.note]);
    if (Object.keys(found).length > 0 || to === null) return;
    send.mutate({ subjectId: to.id, note: note.trim(), shareWithManager: share });
  };

  const refused = writeMessage(send.error);
  return (
    <Drawer
      title={FEEDBACK.give.title}
      description={FEEDBACK.give.description}
      isOpen={overlay.value === 'feedback'}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{FEEDBACK.give.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={FEEDBACK.give.sending} onPress={submit}>
            {FEEDBACK.give.send}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <PersonPicker
          label={FEEDBACK.give.to}
          value={to}
          onChange={(person) => {
            setTo(person);
            setErrors((prev) => ({ ...prev, to: undefined }));
          }}
          excludeIds={[session.person.id]}
          isRequired
          {...fieldError(errors.to)}
        />
        <TextArea
          label={FEEDBACK.give.note}
          description={FEEDBACK.give.noteHelp}
          value={note}
          onChange={(value) => {
            setNote(value);
            setErrors((prev) => ({ ...prev, note: undefined }));
          }}
          isRequired
          {...fieldError(errors.note)}
        />
        <Checkbox label={FEEDBACK.give.share} description={FEEDBACK.give.shareHelp} isSelected={share} onChange={setShare} />
        {refused ? (
          <InlineMessage variant="error" live>
            {refused}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}
