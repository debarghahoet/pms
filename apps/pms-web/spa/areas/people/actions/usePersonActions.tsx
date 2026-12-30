// What an admin does to a person from a row, a drawer or a page: edit, send the invitation again, copy it, make or
// remove an admin, deactivate, reactivate. One hook holds the writes and the confirmations, so the table's rows only
// ask for their menu items and the page renders the dialogs once. Every write that can lose someone access or give it
// asks first, in a confirm dialog that names what happens; every success is a toast, every refusal sits in its dialog.
import { type MenuAction, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useDeactivate, useReactivate, useResendInvitation, useResetSignIn, useSetAdmin } from '../mutations.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { copyInvitation } from './copyInvitation.ts';
import { CopyFallback } from './CopyFallback.tsx';
import { type ActionTarget, type Confirmation } from './model.ts';
import { personMenuItems } from './menuItems.ts';

export type { ActionTarget } from './model.ts';

export interface PersonActions {
  /** The menu's items for this person: those that make sense for their state. */
  readonly items: (person: ActionTarget) => MenuAction[];
  /** The same without Edit, for a menu beside an Edit button. */
  readonly moreItems: (person: ActionTarget) => MenuAction[];
  /** The confirmations and the copy fallback: render once, anywhere on the page. */
  readonly dialogs: ReactNode;
}

/** `onEdit` opens the edit drawer for a person: the page owns the address that does. */
export function usePersonActions({ onEdit }: { onEdit: (id: string) => void }): PersonActions {
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const [confirming, setConfirming] = useState<{ kind: Confirmation; person: ActionTarget } | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const close = (): void => setConfirming(null);

  const resend = useResendInvitation<ActionTarget>((data, person) => {
    const state = data.invitation.sendState;
    if (state === 'sent') toast.success(PEOPLE.actions.resent(person.displayName));
    else if (state === 'not_configured') toast.info(PEOPLE.actions.resentNot(person.displayName));
    else toast.error(PEOPLE.actions.resentFailed(person.displayName));
  });
  const role = useSetAdmin<ActionTarget>((_data, { person, admin }) => {
    close();
    toast.success(admin ? PEOPLE.actions.adminMade(person.displayName) : PEOPLE.actions.adminRemoved(person.displayName));
  });
  const deactivate = useDeactivate<ActionTarget>((_data, person) => {
    close();
    toast.success(PEOPLE.actions.deactivated(person.displayName));
  });
  const reactivate = useReactivate<ActionTarget>((_data, person) => {
    close();
    toast.success(PEOPLE.actions.reactivated(person.displayName));
  });
  const resetSignIn = useResetSignIn<ActionTarget>((_data, person) => {
    close();
    toast.success(PEOPLE.actions.signInReset(person.displayName));
  });
  const writes = { deactivate, reactivate, makeAdmin: role, removeAdmin: role, resetSignIn } as const;

  const items = (person: ActionTarget): MenuAction[] =>
    personMenuItems(
      person,
      { viewOnly, selfId: session.person.id },
      {
        edit: (target) => onEdit(target.id),
        // a menu item has no place for a message: a refusal is a toast, never a silent return
        resend: (target) =>
          resend.mutate(target, {
            onError: (error) => {
              const words = refusalMessage(error);
              if (words !== null) toast.error(words);
            },
          }),
        copy: () => copyInvitation({ onCopied: () => toast.success(PEOPLE.actions.copied), onFallback: setCopyText }),
        confirm: (kind, target) => setConfirming({ kind, person: target }),
      },
    );

  const kind = confirming?.kind ?? 'deactivate';
  const write = writes[kind];
  const run = (): void => {
    if (confirming === null) return;
    const { person } = confirming;
    if (kind === 'makeAdmin' || kind === 'removeAdmin') role.mutate({ person, admin: kind === 'makeAdmin' });
    else if (kind === 'deactivate') deactivate.mutate(person);
    else if (kind === 'resetSignIn') resetSignIn.mutate(person);
    else reactivate.mutate(person);
  };
  const cancel = (): void => {
    write.reset();
    role.reset();
    close();
  };

  const dialogs = (
    <>
      <ConfirmDialog confirming={confirming} isPending={write.isPending} failed={confirming === null ? null : refusalMessage(write.error)} onRun={run} onCancel={cancel} />
      <CopyFallback text={copyText} onClose={() => setCopyText(null)} />
    </>
  );
  return { items, moreItems: (person) => items(person).filter((item) => item.id !== 'edit'), dialogs };
}
