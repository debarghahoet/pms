// The two questions the tree asks before it writes: deactivate a person and move their reports, remove a pod and move its people up. Each
// follows the ConfirmDialog contract (actions/ConfirmDialog.tsx): the consequence is the dialog's description, the safe button has focus,
// Escape and the scrim wait while the write runs, and a refusal shows inside. Both stay mounted and are driven by `isOpen`, so they fade out.
import type { PilotOrgMemberNode, PilotOrgTreeResponse, PilotOrgUnitNode } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { PEOPLE } from '../copy.ts';
import { useDeactivateAndMove, useDeletePod } from '../mutations.ts';
import styles from './orgTree.module.css';
import { movesOnLeaving, movesOnRemoving } from './treeModel.ts';

const MOST_LISTED = 7;

/** Who moves where, at most seven lines and then how many more. */
function Moves({ lines }: { lines: readonly string[] }): ReactNode {
  if (lines.length === 0) return null;
  const rest = lines.length - MOST_LISTED;
  return (
    <ul className={styles.moves} aria-label={PEOPLE.tree.moveListLabel}>
      {lines.slice(0, MOST_LISTED).map((line) => (
        <li key={line} className={styles.move}>
          {line}
        </li>
      ))}
      {rest > 0 ? <li className={styles.move}>{PEOPLE.tree.moreMoves(rest)}</li> : null}
    </ul>
  );
}

export interface DeactivateConfirmProps {
  member: PilotOrgMemberNode | null;
  tree: PilotOrgTreeResponse;
  onClose: () => void;
}

export function DeactivateConfirm({ member, tree, onClose }: DeactivateConfirmProps): ReactNode {
  const words = PEOPLE.tree.deactivateConfirm;
  const deactivate = useDeactivateAndMove((result) => {
    toast.success(PEOPLE.tree.toasts.deactivated(member?.displayName ?? '', result.reparentedCount, result.becameUnassigned));
    onClose();
  });
  const preview = member === null ? null : movesOnLeaving(tree, member);
  const reports = preview?.moves.length ?? 0;
  const name = member?.displayName ?? '';
  const lead =
    preview === null || reports === 0
      ? null
      : preview.toName === null
        ? words.becomeUnassigned(reports, member?.isDepartmentHead === true)
        : words.movesUp(reports, preview.toName);
  const failed = writeMessage(deactivate.error);
  const cancel = (): void => {
    if (deactivate.isPending) return;
    deactivate.reset();
    onClose();
  };
  return (
    <Dialog
      variant="confirm"
      title={words.title(name, reports)}
      description={words.body(name)}
      isOpen={member !== null}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      isKeyboardDismissDisabled={deactivate.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="danger" isPending={deactivate.isPending} pendingLabel={words.working} onPress={() => member !== null && deactivate.mutate({ personId: member.personId })}>
            {words.confirm(reports)}
          </Button>
        </>
      }
    >
      <div className={styles.confirmBody}>
        {lead === null ? null : <p className={styles.lead}>{lead}</p>}
        {preview === null ? null : <Moves lines={preview.moves.map((move) => PEOPLE.tree.move(move.name, preview.toName))} />}
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}

export interface RemovePodConfirmProps {
  pod: PilotOrgUnitNode | null;
  tree: PilotOrgTreeResponse;
  onClose: () => void;
}

export function RemovePodConfirm({ pod, tree, onClose }: RemovePodConfirmProps): ReactNode {
  const words = PEOPLE.tree.removePodConfirm;
  const remove = useDeletePod(() => {
    toast.success(PEOPLE.tree.toasts.podRemoved(pod?.name ?? ''));
    onClose();
  });
  const preview = pod === null ? null : movesOnRemoving(tree, pod);
  const failed = writeMessage(remove.error);
  const cancel = (): void => {
    if (remove.isPending) return;
    remove.reset();
    onClose();
  };
  return (
    <Dialog
      variant="confirm"
      title={words.title(pod?.name ?? '')}
      description={words.body(preview?.toName ?? '')}
      isOpen={pod !== null}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      isKeyboardDismissDisabled={remove.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="danger" isPending={remove.isPending} pendingLabel={words.working} onPress={() => pod !== null && remove.mutate({ id: pod.id })}>
            {words.confirm}
          </Button>
        </>
      }
    >
      <div className={styles.confirmBody}>
        {preview === null ? null : <Moves lines={preview.names.map((moved) => PEOPLE.tree.move(moved, preview.toName))} />}
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}
