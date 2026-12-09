// "Decline to answer": a confirm Dialog with a required reason, used from the request's drawer and from the response
// page. A Dialog may stand over a Drawer (the one stack allowed); the page's own form stays under it untouched.
import { WS_FEEDBACK_ENDPOINTS, WS_FEEDBACK_REASON_MAX } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, TextArea, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { FEEDBACK } from './copy.ts';
import { fieldError } from './parts.tsx';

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
  const decline = useWrite(
    (api, input: { id: string; reason: string }, key) =>
      api.request(WS_FEEDBACK_ENDPOINTS['API-265'], { params: { id: input.id }, body: { reason: input.reason }, idempotencyKey: key }).then((answer) => answer.data),
    {
      invalidates: [['feedback'], ['home']],
      onDone: () => {
        setReason('');
        onOpenChange(false);
        toast.success(FEEDBACK.decline.done);
        onDone?.();
      },
    },
  );
  // the API refuses a reason that is empty or too long: which one it was is clear from what is typed
  const refusedReason = invalidFields(decline.error).includes('reason') ? (reason.trim().length > WS_FEEDBACK_REASON_MAX ? 'long' : 'empty') : null;
  const shown = problem ?? refusedReason;
  const reasonError = shown === null ? undefined : shown === 'long' ? FEEDBACK.decline.reasonTooLong : FEEDBACK.decline.reasonRequired;
  const message = reasonError === undefined ? writeMessage(decline.error) : null;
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
          <Button
            variant="danger"
            isPending={decline.isPending}
            pendingLabel={FEEDBACK.decline.declining}
            onPress={() => {
              const trimmed = reason.trim();
              if (trimmed === '' || trimmed.length > WS_FEEDBACK_REASON_MAX || requestId === undefined) {
                setProblem(trimmed.length > WS_FEEDBACK_REASON_MAX ? 'long' : 'empty');
                return;
              }
              decline.mutate({ id: requestId, reason: reason.trim() });
            }}
          >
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
