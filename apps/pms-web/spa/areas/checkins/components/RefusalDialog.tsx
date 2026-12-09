// The refusal's alert dialog (CMP-16 `conflict`): one action, which closes it; what the person wrote stays.
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { DIALOGS } from '../copy.ts';
import type { Refusal } from '../refusal.ts';

export function RefusalDialog({ refusal, onClose }: { refusal: Refusal | null; onClose: () => void }): ReactNode {
  const words = DIALOGS[refusal ?? 'refused'];
  return (
    <Dialog
      variant="conflict"
      title={words.title}
      description={words.body}
      isOpen={refusal !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <Button variant="primary" slot="close" autoFocus>
          {words.close}
        </Button>
      }
    />
  );
}
