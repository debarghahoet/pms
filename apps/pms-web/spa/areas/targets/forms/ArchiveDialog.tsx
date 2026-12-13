import type { WsTarget } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { useWrite, writeMessage } from '../../../shared/write.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { TARGETS } from '../copy.ts';
import { archiveTarget, WRITE_REFRESH } from '../queries.ts';

/** Asks before archiving a target: it leaves the lists and takes no more entries, and keeps what it has. */
export function ArchiveDialog({ target, viewOnly, isOpen = true, onClose }: { target: WsTarget; viewOnly: boolean; isOpen?: boolean; onClose: () => void }): ReactNode {
  const archive = useWrite(archiveTarget, {
    invalidates: WRITE_REFRESH,
    onDone: () => {
      toast.success(TARGETS.archive.done);
      onClose();
    },
  });
  const message = writeMessage(archive.error);
  return (
    <Dialog
      variant="confirm"
      title={TARGETS.archive.title(target.metricName)}
      description={TARGETS.archive.body}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={archive.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {TARGETS.archive.keep}
          </Button>
          <Button variant="danger" isPending={archive.isPending} pendingLabel={TARGETS.archive.archiving} onPress={() => archive.mutate(target.id)} {...viewOnlyProps(viewOnly)}>
            {TARGETS.archive.confirm}
          </Button>
        </>
      }
    >
      {message ? <InlineMessage variant="error" live>{message}</InlineMessage> : null}
    </Dialog>
  );
}
