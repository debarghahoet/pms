// The direct manager's reply to a submission, written once and editable: the same drawer for both, with the saved reply in the field.
import { PILOT_TEXT_MAX, type PilotSelfFeedback } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { refusedWith, useReply } from '../mutations.ts';
import { fieldError } from './fields.ts';
import styles from './self-feedback.module.css';

export interface ReplyDrawerProps {
  item: PilotSelfFeedback;
  onClose: () => void;
}

/** Mounted only while open, so its field starts from the saved reply each time. */
export function ReplyDrawer({ item, onClose }: ReplyDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const editing = item.reply !== null;
  const [comment, setComment] = useState(item.reply?.comment ?? '');
  const [error, setError] = useState<string | undefined>();
  const send = useReply(() => {
    toast.success(editing ? COPY.replyForm.saved : COPY.replyForm.sent);
    onClose();
  });
  const submit = (): void => {
    const text = comment.trim();
    if (text === '') return setError(COPY.replyForm.required);
    if (text.length > PILOT_TEXT_MAX) return setError(COPY.replyForm.tooLong);
    setError(undefined);
    send.mutate({ id: item.id, comment: text });
  };
  const refused = refusedWith(send.error, {});
  return (
    <Drawer
      title={editing ? COPY.replyForm.editTitle : COPY.replyForm.title}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      isDismissable={!send.isPending}
      isKeyboardDismissDisabled={send.isPending}
      footer={
        <>
          <Button slot="close">{COPY.replyForm.cancel}</Button>
          <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={send.isPending} pendingLabel={COPY.replyForm.saving} onPress={submit}>
            {editing ? COPY.replyForm.saveEdit : COPY.replyForm.save}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <TextArea
          label={COPY.replyForm.comment}
          description={COPY.form.answerHelp}
          value={comment}
          onChange={(value) => {
            setComment(value);
            setError(undefined);
          }}
          isRequired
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
