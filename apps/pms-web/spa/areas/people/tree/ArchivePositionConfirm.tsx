// The question before a position is archived: how many people hold it, and that it can be restored. Archiving is the one write on the
// Positions card that takes something off every holder's row, so it asks first (the dialog contract of actions/ConfirmDialog.tsx).
import type { PilotPosition } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';

const W = PEOPLE.tree.positions.archiveConfirm;

export interface ArchivePositionConfirmProps {
  position: PilotPosition | null;
  isPending: boolean;
  error: unknown;
  onConfirm: (position: PilotPosition) => void;
  onClose: () => void;
}

export function ArchivePositionConfirm({ position, isPending, error, onConfirm, onClose }: ArchivePositionConfirmProps): ReactNode {
  const failed = refusalMessage(error);
  return (
    <Dialog
      variant="confirm"
      title={W.title(position?.name ?? '')}
      description={W.body(position?.assignedCount ?? 0)}
      isOpen={position !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      isKeyboardDismissDisabled={isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {W.keep}
          </Button>
          <Button variant="danger" isPending={isPending} pendingLabel={W.working} onPress={() => position !== null && onConfirm(position)}>
            {W.confirm}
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
