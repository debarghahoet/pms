// Removing a pod: the same confirmation contract as deactivating a person (TreeConfirms.tsx). Who moves is the server's dry run (API-402);
// until it arrives the list is bars, as many as the tree's own data says by the same rule, and if it cannot be read the tree's data says it.
import type { PilotOrgTreeResponse, PilotOrgUnitNode } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useDeletePod } from '../mutations.ts';
import { pilotPodPlanQuery } from '../queries.ts';
import { Moves, MovesSkeleton } from './MovesList.tsx';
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
  const waiting = pod !== null && plan.data === undefined && !plan.isError;
  const lines = plan.data === undefined ? (local?.moves.map((move) => PEOPLE.tree.move(move.name, move.to)) ?? []) : plan.data.items.map((item) => PEOPLE.tree.move(item.displayName, item.newManagerName));
  // the pods under it are in the tree already, so their line is there from the start
  const pods = plan.data?.movedUnits ?? local?.pods ?? 0;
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
        {waiting ? <MovesSkeleton count={local?.moves.length ?? 0} /> : <Moves lines={lines} />}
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
