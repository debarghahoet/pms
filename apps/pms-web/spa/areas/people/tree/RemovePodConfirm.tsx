// Removing a pod: the same confirmation contract as deactivating a person (TreeConfirms.tsx). Who moves is the server's dry run (API-402);
// until it arrives, and if it cannot be read, the tree's own data says it.
import type { PilotOrgTreeResponse, PilotOrgUnitNode } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useDeletePod } from '../mutations.ts';
import { pilotPodPlanQuery } from '../queries.ts';
import { Moves } from './MovesList.tsx';
import styles from './orgTree.module.css';
import { movesOnRemoving } from './treeModel.ts';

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
  const { api } = useWorkspace();
  const plan = useQuery({ ...pilotPodPlanQuery(api, pod?.id ?? ''), enabled: pod !== null });
  const local = pod === null ? null : movesOnRemoving(tree, pod);
  const lines = plan.data === undefined ? (local?.names.map((moved) => PEOPLE.tree.move(moved, local.toName)) ?? []) : plan.data.items.map((item) => PEOPLE.tree.move(item.displayName, item.newManagerName));
  const pods = plan.data?.movedUnits ?? 0;
  const failed = refusalMessage(remove.error);
  const cancel = (): void => {
    if (remove.isPending) return;
    remove.reset();
    onClose();
  };
  return (
    <Dialog
      variant="confirm"
      title={words.title(pod?.name ?? '')}
      description={words.body(local?.toName ?? '')}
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
        <Moves lines={lines} />
        {pods === 0 ? null : <p className={styles.lead}>{PEOPLE.tree.podsMove(pods)}</p>}
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}
