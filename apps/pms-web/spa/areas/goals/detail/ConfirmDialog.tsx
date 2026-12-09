// The confirmation over the drawer for the actions that cannot be taken back lightly: close, cancel or withdraw the goal, or
// remove a key result. The only overlay allowed on top of the drawer. "Keep" is the default focus, so Enter does no harm.
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { type Confirm, confirmText } from './mode.ts';

export interface ConfirmDialogProps {
  confirm: Confirm;
  /** The goal's title, which the question names. */
  goalTitle: string;
  pending: boolean;
  /** What the server refused with, shown in the dialog, beside the buttons that sent it. */
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ confirm, goalTitle, pending, error, onConfirm, onClose }: ConfirmDialogProps): ReactNode {
  const viewOnly = useViewOnly();
  const text = confirm === null ? null : confirmText(confirm, goalTitle);
  return (
    <Dialog
      variant="confirm"
      title={text?.title ?? ''}
      description={text?.body}
      isOpen={confirm !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={pending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {text?.keep ?? GOALS.confirm.keep}
          </Button>
          <Button variant="danger" isPending={pending} pendingLabel={GOALS.confirm.working} {...viewOnlyProps(viewOnly)} onPress={onConfirm}>
            {text?.confirm}
          </Button>
        </>
      }
    >
      <Refusal error={error} />
    </Dialog>
  );
}
