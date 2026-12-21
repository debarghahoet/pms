// The question the tree asks before it deactivates a person and moves their reports (removing a pod is RemovePodConfirm.tsx). Each
// follows the ConfirmDialog contract (actions/ConfirmDialog.tsx): the consequence is the dialog's description, the safe button has focus,
// Escape and the scrim wait while the write runs, and a refusal shows inside. Both stay mounted and are driven by `isOpen`, so they fade out.
// Who moves where is the server's own dry run (API-401, API-402), from the plan the write uses. Until it arrives the lead and the list are bars,
// as many as the tree's own data says, so the plan lands in the same boxes; if it cannot be read, the tree's own data says it.
import type { PilotOrgMemberNode, PilotOrgTreeResponse } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, SkeletonBar, toast, useSkeleton } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useDeactivateAndMove } from '../mutations.ts';
import { pilotSlashPlanQuery } from '../queries.ts';
import { Moves, MovesSkeleton } from './MovesList.tsx';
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
  const { api } = useWorkspace();
  const plan = useQuery({ ...pilotSlashPlanQuery(api, member?.personId ?? ''), enabled: member !== null });
  const local = member === null ? null : movesOnLeaving(tree, member);
  const waiting = member !== null && plan.data === undefined && !plan.isError;
  const leadRegion = useSkeleton(waiting);
  // the server's plan once it is in: each person with the manager they will have
  const moves = plan.data?.items.map((item) => ({ name: item.displayName, to: item.newManagerName })) ?? local?.moves.map((move) => ({ name: move.name, to: local.toName })) ?? [];
  const reports = moves.length;
  const name = member?.displayName ?? '';
  const targets = [...new Set(moves.map((move) => move.to))];
  const lead =
    reports === 0
      ? null
      : targets.length === 1 && targets[0] === null
        ? words.becomeUnassigned(reports, member?.isDepartmentHead === true)
        : targets.length === 1 && targets[0] !== undefined && targets[0] !== null
          ? words.movesUp(reports, targets[0])
          : words.moves(reports);
  const failed = refusalMessage(deactivate.error);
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
        {lead === null ? null : waiting ? (
          <p className={styles.lead} {...leadRegion}>
            <SkeletonBar width="64%" />
          </p>
        ) : (
          <p className={styles.lead}>{lead}</p>
        )}
        {waiting ? <MovesSkeleton count={reports} /> : <Moves lines={moves.map((move) => PEOPLE.tree.move(move.name, move.to))} />}
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}
