// The direct manager's reply to a submission, written once and editable: the same drawer for both, with the saved reply in the field.
import { PILOT_TEXT_MAX, type PilotSelfFeedback } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { refusedWith, useReply } from '../mutations.ts';
import { fieldError } from './fields.ts';
import styles from './self-feedback.module.css';

export interface ReplyDrawerProps {
  /** The submission replied to; kept by the caller while the drawer fades out. Null before the first one. */
  item: PilotSelfFeedback | null;
  isOpen: boolean;
  onClose: () => void;
}

/** Always mounted, so it fades as it closes; its field starts from the saved reply each time it opens. */
export function ReplyDrawer({ item, isOpen, onClose }: ReplyDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const editing = item?.reply != null;
  const saved = item?.reply?.comment ?? '';
  const [comment, setComment] = useState(saved);
  const [error, setError] = useState<string | undefined>();
  useEffect(() => {
    if (isOpen) {
      setComment(saved);
      setError(undefined);
    }
  }, [isOpen, item?.id, saved]);
  const send = useReply(() => {
    toast.success(editing ? COPY.replyForm.saved : COPY.replyForm.sent);
    onClose();
  });
  const submit = (): void => {
    const text = comment.trim();
    if (text === '') return setError(COPY.replyForm.required);
    if (text.length > PILOT_TEXT_MAX) return setError(COPY.replyForm.tooLong);
    setError(undefined);
    if (item !== null) send.mutate({ id: item.id, comment: text });
  };
  const refused = refusedWith(send.error, {});
  return (
    <Drawer
      title={editing ? COPY.replyForm.editTitle : COPY.replyForm.title}
      description={COPY.replyForm.description}
      isOpen={isOpen}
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
