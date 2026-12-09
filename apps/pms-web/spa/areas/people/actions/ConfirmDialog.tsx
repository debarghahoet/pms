import { Button, Dialog, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { CONFIRM, type ActionTarget, type Confirmation } from './model.ts';

export interface ConfirmDialogProps {
  /** What is being confirmed, or null while the dialog is closed. */
  confirming: { kind: Confirmation; person: ActionTarget } | null;
  /** The write is running: the dialog cannot be dismissed under it. */
  isPending: boolean;
  /** Why the server refused, in words, to show inside the dialog; null for none. */
  failed: string | null;
  onRun: () => void;
  /** Closes without doing it. Ignored by the dialog while the write is running. */
  onCancel: () => void;
}

/** The question before a write that can lose someone access or give it: what happens, and a button that names it. */
export function ConfirmDialog({ confirming, isPending, failed, onRun, onCancel }: ConfirmDialogProps): ReactNode {
  const kind = confirming?.kind ?? 'deactivate';
  const words = CONFIRM[kind];
  return (
    <Dialog
      variant="confirm"
      title={words.title(confirming?.person.displayName ?? '')}
      description={words.body}
      isOpen={confirming !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
      isKeyboardDismissDisabled={isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant={kind === 'deactivate' ? 'danger' : 'primary'} isPending={isPending} pendingLabel={words.working} onPress={onRun}>
            {words.confirm}
          </Button>
        </>
      }
    >
      {failed === null ? null : (
        <InlineMessage variant="error" live>
          {failed}
        </InlineMessage>
      )}
    </Dialog>
  );
}
