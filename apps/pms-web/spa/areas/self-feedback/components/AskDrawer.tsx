// A manager asks a report for self feedback: an optional note, then the request goes to them. A refusal from the API (a request is
// already open, which another tab may have made) shows beside the buttons and keeps the note.
import { PILOT_REQUEST_NOTE_MAX, type WsPerson } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { refusedWith, useAsk } from '../mutations.ts';
import { fieldError } from './fields.ts';
import styles from './self-feedback.module.css';

export interface AskDrawerProps {
  person: WsPerson;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

export function AskDrawer({ person, isOpen, onOpenChange }: AskDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | undefined>();
  const send = useAsk(() => {
    toast.success(COPY.ask.sent);
    setNote('');
    onOpenChange(false);
  });
  const submit = (): void => {
    if (note.trim().length > PILOT_REQUEST_NOTE_MAX) {
      setError(COPY.ask.tooLong);
      return;
    }
    setError(undefined);
    send.mutate({ personId: person.id, ...(note.trim() === '' ? {} : { note: note.trim() }) });
  };
  const refused = refusedWith(send.error, { request_open: COPY.ask.open });
  return (
    <Drawer
      title={COPY.ask.title}
      description={COPY.ask.description(person.displayName)}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{COPY.form.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={COPY.ask.sending} onPress={submit}>
            {COPY.ask.send}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <TextArea
          label={COPY.ask.note}
          description={COPY.ask.noteHelp}
          value={note}
          onChange={(value) => {
            setNote(value);
            setError(undefined);
          }}
          {...fieldError(error)}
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
