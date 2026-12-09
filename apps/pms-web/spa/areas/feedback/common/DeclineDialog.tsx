// "Decline to answer": a confirm Dialog with a required reason, used from the request's drawer and from the response
// page. A Dialog may stand over a Drawer (the one stack allowed); the page's own form stays under it untouched.
import { WS_FEEDBACK_REASON_MAX } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { FEEDBACK } from '../copy.ts';
import { useDeclineRequest } from '../mutations.ts';
import { announceProblems, fieldError } from './fields.ts';

export interface DeclineDialogProps {
  requestId: string | undefined;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** After the decline has been saved and the lists read again. */
  onDone?: () => void;
}

export function DeclineDialog({ requestId, isOpen, onOpenChange, onDone }: DeclineDialogProps): ReactNode {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<'empty' | 'long' | null>(null);
  const decline = useDeclineRequest(() => {
    setReason('');
    onOpenChange(false);
    toast.success(FEEDBACK.decline.done);
    onDone?.();
  });
  // the API refuses a reason that is empty or too long: which one it was is clear from what is typed
  const refusedReason = invalidFields(decline.error).includes('reason') ? (reason.trim().length > WS_FEEDBACK_REASON_MAX ? 'long' : 'empty') : null;
  const shown = problem ?? refusedReason;
  const reasonError = shown === null ? undefined : shown === 'long' ? FEEDBACK.decline.reasonTooLong : FEEDBACK.decline.reasonRequired;
  const message = reasonError === undefined ? writeMessage(decline.error) : null;

  const confirm = (): void => {
    const trimmed = reason.trim();
    if (trimmed === '' || trimmed.length > WS_FEEDBACK_REASON_MAX || requestId === undefined) {
      const found = trimmed.length > WS_FEEDBACK_REASON_MAX ? 'long' : 'empty';
      setProblem(found);
      announceProblems([found === 'long' ? FEEDBACK.decline.reasonTooLong : FEEDBACK.decline.reasonRequired]);
      return;
    }
    decline.mutate({ id: requestId, reason: trimmed });
  };

  return (
    <Dialog
      variant="confirm"
      title={FEEDBACK.decline.title}
      description={FEEDBACK.decline.body}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={decline.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {FEEDBACK.decline.keep}
          </Button>
          <Button variant="danger" isPending={decline.isPending} pendingLabel={FEEDBACK.decline.declining} onPress={confirm}>
            {FEEDBACK.decline.confirm}
          </Button>
        </>
      }
    >
      <TextArea
        label={FEEDBACK.decline.reason}
        description={FEEDBACK.decline.reasonHelp}
        value={reason}
        onChange={(value) => {
          setReason(value);
          setProblem(null);
        }}
        isRequired
        {...fieldError(reasonError)}
      />
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
    </Dialog>
  );
}
