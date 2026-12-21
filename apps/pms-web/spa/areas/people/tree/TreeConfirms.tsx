// The question the tree asks before it deactivates a person and moves their reports (removing a pod is RemovePodConfirm.tsx). Each
// follows the ConfirmDialog contract (actions/ConfirmDialog.tsx): the consequence is the dialog's description, the safe button has focus,
// Escape and the scrim wait while the write runs, and a refusal shows inside. Both stay mounted and are driven by `isOpen`, so they fade out.
// Who moves where is the server's own dry run (API-401), from the plan the write uses (DeactivatePlan.tsx, shared with People admin's
// confirmation): until it arrives the lead and the list are bars and the danger button waits; nothing is worded from the tree's own guess.
import type { PilotOrgMemberNode, PilotOrgTreeResponse } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useDeactivateAndMove } from '../mutations.ts';
import { DeactivatePlanBody, useDeactivatePlan } from './DeactivatePlan.tsx';
import styles from './orgTree.module.css';
import { movesOnLeaving } from './treeModel.ts';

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
  const plan = useDeactivatePlan(member?.personId ?? null, member !== null, member?.isDepartmentHead === true);
  // the tree's own count only sizes the bars (it counts this department, the server every department); the words are the plan's
  const estimate = member === null ? 0 : movesOnLeaving(tree, member).moves.length;
  const name = member?.displayName ?? '';
  const failed = refusalMessage(deactivate.error);
  const cancel = (): void => {
    if (deactivate.isPending) return;
    deactivate.reset();
    onClose();
  };
  return (
    <Dialog
      variant="confirm"
      title={words.title(name)}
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
          <Button variant="danger" isPending={deactivate.isPending || plan.waiting} pendingLabel={plan.waiting ? words.checking : words.working} onPress={() => member !== null && deactivate.mutate({ personId: member.personId })}>
            {words.confirm}
          </Button>
        </>
      }
    >
      <div className={styles.confirmBody}>
        <DeactivatePlanBody plan={plan} estimate={estimate} />
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}
