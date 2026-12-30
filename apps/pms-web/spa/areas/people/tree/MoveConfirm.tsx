// The question after a person's row is dragged onto another's: the first then reports to the second (API-397, the manager alone, with the
// optional reason the Assign drawer takes). The success toast offers Undo, which puts the previous manager back.
import { PILOT_OVERRIDE_REASON_MAX, type PilotOrgTreeResponse } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, TextField, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useAssignOrgMember, useResetOrgOverride } from '../mutations.ts';
import styles from './orgTree.module.css';
import { type MovePlan, namesOf } from './treeModel.ts';

const W = PEOPLE.tree.moveConfirm;
const REASON = PEOPLE.tree.assignDrawer;
const TOASTS = PEOPLE.tree.toasts;

type Move = Extract<MovePlan, { ok: true }>;

export interface MoveConfirmProps {
  /** The drop being confirmed, or null while the dialog is closed. */
  move: Move | null;
  tree: PilotOrgTreeResponse;
  onClose: () => void;
}

/**
 * Puts the line back as it was. The server marks every manager it is sent as set by hand, so a line that was not (Keka's to change) also
 * has that mark cleared, and one that was keeps its reason (the pod's own placement is known by its reason).
 */
function useUndoMove(): (move: Move, previousName: string | null) => void {
  const assign = useAssignOrgMember();
  const reset = useResetOrgOverride();
  return ({ person }, previousName) => {
    const held = person.overrides.find((entry) => entry.field === 'manager');
    // what the shell already says (no answer, a pause, read-only) is not said twice
    const failed = (error: unknown, words: string): void => {
      if (writeMessage(error) !== null) toast.error(words);
    };
    const back = async (): Promise<void> => {
      try {
        await assign.mutateAsync({ personId: person.personId, managerId: person.managerId, ...(held?.reason ? { overrideReason: held.reason } : {}) });
      } catch (error) {
        failed(error, TOASTS.undoFailed(person.displayName));
        return;
      }
      try {
        if (held === undefined) await reset.mutateAsync({ personId: person.personId, field: 'manager', applyKeka: false });
      } catch (error) {
        failed(error, TOASTS.stillByHand(person.displayName, previousName));
        return;
      }
      toast.success(TOASTS.moveUndone(person.displayName, previousName));
    };
    void back();
  };
}

export function MoveConfirm({ move, tree, onClose }: MoveConfirmProps): ReactNode {
  const [reason, setReason] = useState('');
  // as in the Assign drawer, a too long reason is said once it is sent, not while it is typed
  const [shown, setShown] = useState(false);
  const undo = useUndoMove();
  const assign = useAssignOrgMember(() => {
    if (move === null) return;
    // a manager in another department may not be named in this tree: the undo's toast then names nobody
    const previousName = move.person.managerId === null ? null : (namesOf(tree).get(move.person.managerId) ?? null);
    toast.success(TOASTS.moved(move.person.displayName, move.target.displayName), { action: { label: W.undo, name: W.undoName(move.person.displayName, move.target.displayName), onAction: () => undo(move, previousName) } });
    close();
  });
  const close = (): void => {
    setReason('');
    setShown(false);
    assign.reset();
    onClose();
  };

  const tooLong = reason.trim().length > PILOT_OVERRIDE_REASON_MAX;
  const pod = move === null ? undefined : tree.pods.find((candidate) => candidate.id === move.person.podId);
  const lines =
    move === null
      ? []
      : [move.carried === 0 ? null : W.carried(move.carried), pod === undefined ? null : W.staysInPod(pod.name), move.person.hasKekaLink ? W.keka : null].filter((line): line is string => line !== null);
  const failed = assign.error === null ? null : invalidFields(assign.error).includes('managerId') ? REASON.errors.manager : refusalMessage(assign.error);
  const run = (): void => {
    setShown(true);
    if (move === null || tooLong) return;
    assign.mutate({ personId: move.person.personId, managerId: move.target.personId, ...(reason.trim() === '' ? {} : { overrideReason: reason.trim() }) });
  };

  return (
    <Dialog
      variant="confirm"
      title={W.title(move?.person.displayName ?? '', move?.target.displayName ?? '')}
      description={W.body(move?.target.displayName ?? '')}
      isOpen={move !== null}
      onOpenChange={(open) => {
        if (!open && !assign.isPending) close();
      }}
      isKeyboardDismissDisabled={assign.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {W.keep}
          </Button>
          <Button variant="primary" isPending={assign.isPending} pendingLabel={W.working} onPress={run}>
            {W.confirm}
          </Button>
        </>
      }
    >
      <div className={styles.confirmBody}>
        {lines.map((line) => (
          <p key={line} className={styles.lead}>
            {line}
          </p>
        ))}
        <TextField label={REASON.reason} description={REASON.reasonHelp} value={reason} onChange={setReason} {...(shown && tooLong ? { errorMessage: REASON.errors.long(PILOT_OVERRIDE_REASON_MAX) } : {})} />
        {failed === null ? null : (
          <InlineMessage variant="error" live>
            {failed}
          </InlineMessage>
        )}
      </div>
    </Dialog>
  );
}
