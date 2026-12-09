// A confirm Dialog over the request's drawer (the one stack allowed): close it, or release its results. A refusal from
// the API shows inside the dialog, so it is read where the press was.
import { Button, Dialog, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';

export interface ConfirmDialogProps {
  title: string;
  body: string;
  /** The safe choice, which has focus when the dialog opens. */
  keep: string;
  confirm: string;
  /** The confirm button's name while it is busy. */
  confirming: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  isPending: boolean;
  onConfirm: () => void;
  /** What the API refused with, in words; null when nothing is wrong. */
  error: string | null;
}

export function ConfirmDialog({ title, body, keep, confirm, confirming, isOpen, onOpenChange, isPending, onConfirm, error }: ConfirmDialogProps): ReactNode {
  return (
    <Dialog
      variant="confirm"
      title={title}
      description={body}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {keep}
          </Button>
          <Button variant="danger" isPending={isPending} pendingLabel={confirming} onPress={onConfirm}>
            {confirm}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineMessage variant="error" live>
          {error}
        </InlineMessage>
      ) : null}
    </Dialog>
  );
}
