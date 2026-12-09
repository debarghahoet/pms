// What an admin does to a person from a row, a drawer or a page: edit, send the invitation again, copy it, make or
// remove an admin, deactivate, reactivate. One hook holds the writes and the confirmations, so the table's rows only
// ask for their menu items and the page renders the dialogs once. Every write that can lose someone access or give it
// asks first, in a confirm dialog that names what happens; every success is a toast, every refusal sits in its dialog.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleState } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, type MenuAction, TextArea, toast } from '@pms/ui';
import { type ReactNode, useRef, useState } from 'react';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite } from '../../shared/write.ts';
import { invitationMessage, PEOPLE } from './copy.ts';
import { refusalMessage } from './errors.ts';
import { PEOPLE_READS } from './queries.ts';

/** What the actions need to know of a person. */
export interface ActionTarget {
  readonly id: string;
  readonly displayName: string;
  readonly state: WsPeopleState;
  readonly isAdmin: boolean;
}

type Confirmation = 'deactivate' | 'reactivate' | 'makeAdmin' | 'removeAdmin';

const CONFIRM = {
  deactivate: PEOPLE.actions.deactivateConfirm,
  reactivate: PEOPLE.actions.reactivateConfirm,
  makeAdmin: PEOPLE.actions.makeAdminConfirm,
  removeAdmin: PEOPLE.actions.removeAdminConfirm,
} as const;

export interface PersonActions {
  /** The menu's items for this person: those that make sense for their state. */
  readonly items: (person: ActionTarget) => MenuAction[];
  /** The confirmations and the copy fallback: render once, anywhere on the page. */
  readonly dialogs: ReactNode;
}

/** `onEdit` opens the edit drawer for a person: the page owns the address that does. */
export function usePersonActions({ onEdit }: { onEdit: (id: string) => void }): PersonActions {
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const [confirming, setConfirming] = useState<{ kind: Confirmation; person: ActionTarget } | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const close = () => setConfirming(null);

  const resend = useWrite(
    (client, person: ActionTarget, idempotencyKey) =>
      client.request(WS_PEOPLE_ENDPOINTS['API-310'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: (data, person) => {
        const state = data.invitation.sendState;
        if (state === 'sent') toast.success(PEOPLE.actions.resent(person.displayName));
        else if (state === 'not_configured') toast.info(PEOPLE.actions.resentNot(person.displayName));
        else toast.error(PEOPLE.actions.resentFailed(person.displayName));
      },
    },
  );
  const role = useWrite(
    (client, { person, admin }: { person: ActionTarget; admin: boolean }, idempotencyKey) =>
      client.request(WS_PEOPLE_ENDPOINTS['API-307'], { params: { id: person.id }, body: { admin }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: (_data, { person, admin }) => {
        close();
        toast.success(admin ? PEOPLE.actions.adminMade(person.displayName) : PEOPLE.actions.adminRemoved(person.displayName));
      },
    },
  );
  const deactivate = useWrite(
    (client, person: ActionTarget, idempotencyKey) =>
      client.request(WS_PEOPLE_ENDPOINTS['API-308'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: (_data, person) => {
        close();
        toast.success(PEOPLE.actions.deactivated(person.displayName));
      },
    },
  );
  const reactivate = useWrite(
    (client, person: ActionTarget, idempotencyKey) =>
      client.request(WS_PEOPLE_ENDPOINTS['API-309'], { params: { id: person.id }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: (_data, person) => {
        close();
        toast.success(PEOPLE.actions.reactivated(person.displayName));
      },
    },
  );
  const writes = { deactivate, reactivate, makeAdmin: role, removeAdmin: role } as const;

  const copy = (): void => {
    const text = invitationMessage(window.location.origin);
    // The clipboard needs a secure page and a permission; where it is missing or refuses, the text is shown to select.
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (clipboard === undefined) {
      setCopyText(text);
      return;
    }
    clipboard.writeText(text).then(
      () => toast.success(PEOPLE.actions.copied),
      () => setCopyText(text),
    );
  };

  const items = (person: ActionTarget): MenuAction[] => {
    const write = viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
    const self = person.id === session.person.id;
    const out: MenuAction[] = [];
    if (person.state !== 'deactivated') out.push({ id: 'edit', label: PEOPLE.actions.edit, ...write, onAction: () => onEdit(person.id) });
    if (person.state === 'invited') {
      out.push({
        id: 'resend',
        label: PEOPLE.actions.resend,
        ...write,
        // a menu item has no place for a message: a refusal is a toast, never a silent return
        onAction: () =>
          resend.mutate(person, {
            onError: (error) => {
              const words = refusalMessage(error);
              if (words !== null) toast.error(words);
            },
          }),
      });
      out.push({ id: 'copy', label: PEOPLE.actions.copy, onAction: copy });
    }
    if (person.state !== 'deactivated') {
      out.push(
        person.isAdmin
          ? { id: 'removeAdmin', label: PEOPLE.actions.removeAdmin, ...write, onAction: () => setConfirming({ kind: 'removeAdmin', person }) }
          : { id: 'makeAdmin', label: PEOPLE.actions.makeAdmin, ...write, onAction: () => setConfirming({ kind: 'makeAdmin', person }) },
      );
      out.push({
        id: 'deactivate',
        label: PEOPLE.actions.deactivate,
        tone: 'danger',
        ...(viewOnly ? { disabledReason: PEOPLE.viewOnly } : self ? { disabledReason: PEOPLE.actions.deactivateSelf } : {}),
        onAction: () => setConfirming({ kind: 'deactivate', person }),
      });
    } else {
      out.push({ id: 'reactivate', label: PEOPLE.actions.reactivate, ...write, onAction: () => setConfirming({ kind: 'reactivate', person }) });
    }
    return out;
  };

  const kind = confirming?.kind ?? 'deactivate';
  const person = confirming?.person ?? null;
  const words = CONFIRM[kind];
  const write = writes[kind];
  const run = (): void => {
    if (person === null) return;
    if (kind === 'makeAdmin' || kind === 'removeAdmin') role.mutate({ person, admin: kind === 'makeAdmin' });
    else if (kind === 'deactivate') deactivate.mutate(person);
    else reactivate.mutate(person);
  };
  const failed = confirming === null ? null : refusalMessage(write.error);

  const dialogs = (
    <>
      <Dialog
        variant="confirm"
        title={words.title(person?.displayName ?? '')}
        description={words.body}
        isOpen={confirming !== null}
        onOpenChange={(open) => {
          if (open || write.isPending) return;
          write.reset();
          role.reset();
          close();
        }}
        isKeyboardDismissDisabled={write.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {words.keep}
            </Button>
            <Button variant={kind === 'deactivate' ? 'danger' : 'primary'} isPending={write.isPending} pendingLabel={words.working} onPress={run}>
              {words.confirm}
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
      <CopyFallback text={copyText} onClose={() => setCopyText(null)} />
    </>
  );
  return { items, dialogs };
}

/** Where the clipboard can't be used: the invitation, selected, for the person to copy by hand. */
function CopyFallback({ text, onClose }: { text: string | null; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <Dialog
      variant="form"
      title={PEOPLE.actions.copy}
      description={PEOPLE.actions.copyFailed}
      isOpen={text !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button slot="close">{PEOPLE.close}</Button>}
    >
      <TextArea
        ref={ref}
        label={PEOPLE.actions.copyFallbackLabel}
        value={text ?? ''}
        onChange={() => undefined}
        autoFocus
        onFocus={() => ref.current?.select()}
      />
    </Dialog>
  );
}
