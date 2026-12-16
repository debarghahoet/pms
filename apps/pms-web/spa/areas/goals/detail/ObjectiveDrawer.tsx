// A goal's details in a drawer over the list, tied to `?objective=` so the address opens it and Back closes it. One drawer
// serves every task on the goal: it reads, and it switches its body and footer to the edit form, a key result's form, a
// progress update or a return note (never a second overlay; only a confirmation may sit on top). Which actions it offers
// come from the server (`can`), never from a guess.
import type { WsOkrKeyResult, WsOkrLevel } from '@pms/contracts/api';
import { Drawer } from '@pms/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { useObjective } from '../queries.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { DrawerBody } from './DrawerBody.tsx';
import { DrawerFooter } from './DrawerFooter.tsx';
import { FOCUS_KEYS, focusInDrawer } from './focus.ts';
import type { HeldButton } from './heldFooter.ts';
import { preloadDrawerForms } from './lazyForm.ts';
import { type Confirm, drawerTitle, type Mode } from './mode.ts';
import { useGoalActions } from './useGoalActions.ts';

const VIEW: Mode = { kind: 'view' };

export interface ObjectiveDrawerProps {
  /** The goal in the URL, or undefined while the drawer is closed. */
  id: string | undefined;
  /** The title the list already has, so the drawer is named before its read arrives. */
  listTitle: string | undefined;
  /** The buttons the goal's row in the lists says the footer will have, held until the goal is read (./heldFooter.ts); null when it does not say. */
  held: readonly HeldButton[] | null;
  onOpenChange: (isOpen: boolean) => void;
  /** Starts a new goal aligned to this one, in place of this drawer. */
  onAlign: (parentId: string, level: Extract<WsOkrLevel, 'department' | 'individual'>) => void;
  /** Opens another goal in this drawer in place of this one (the history keeps one entry, so Close and Back still close it). */
  onHop: (id: string) => void;
}

export function ObjectiveDrawer({ id, listTitle, held, onOpenChange, onAlign, onHop }: ObjectiveDrawerProps): ReactNode {
  // keep the last goal on screen while the drawer slides away, and start each goal on its details
  const [shown, setShown] = useState(id);
  const [mode, setMode] = useState<Mode>(VIEW);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [formPending, setFormPending] = useState(false);
  if (id !== undefined && id !== shown) setShown(id);
  const read = useObjective(shown);
  const detail = read.data ?? null;
  const o = detail?.objective;

  const actions = useGoalActions(detail, { closeConfirm: () => setConfirm(null), closeDrawer: () => onOpenChange(false) });
  const { reset, resetConfirm } = actions;
  useEffect(() => {
    if (id === undefined) return;
    setMode(VIEW);
    setConfirm(null);
    reset();
  }, [id, reset]);
  const loaded = detail !== null;
  useEffect(() => {
    if (loaded) preloadDrawerForms();
  }, [loaded]);

  // back from a form, focus returns to the control that opened it (it left with the form's footer)
  const opener = useRef<string | null>(null);
  const inForm = useRef(false);
  useEffect(() => {
    if (mode.kind !== 'view') inForm.current = true;
    else if (inForm.current) {
      inForm.current = false;
      focusInDrawer(opener.current);
    }
  }, [mode]);
  const open = useCallback((next: Mode, key: string | null) => {
    opener.current = key;
    setMode(next);
  }, []);
  const toView = useCallback(() => setMode(VIEW), []);
  const ask = useCallback(
    (what: NonNullable<Confirm>) => {
      resetConfirm();
      setConfirm(what);
    },
    [resetConfirm],
  );
  const onPending = useCallback((pending: boolean) => setFormPending(pending), []);

  const keyResults = useMemo(
    () => ({
      onAdd: () => open({ kind: 'kr', kr: null }, FOCUS_KEYS.addKeyResult),
      onEdit: (kr: WsOkrKeyResult) => open({ kind: 'kr', kr }, null),
      onUpdate: (kr: WsOkrKeyResult) => open({ kind: 'update', kr }, FOCUS_KEYS.update(kr.id)),
      onRemove: (kr: WsOkrKeyResult) => ask({ removeKr: kr }),
    }),
    [open, ask],
  );
  const confirmed = (): void => {
    if (o === undefined || confirm === null) return;
    if (typeof confirm === 'object') actions.removeKr.mutate(confirm.removeKr.id);
    else actions.changeState.mutate({ id: o.id, state: confirm === 'close' ? 'closed' : 'cancelled' });
  };

  return (
    <>
      <Drawer
        title={drawerTitle(mode, o?.title ?? listTitle)}
        closeLabel={GOALS.drawer.closeLabel}
        {...(mode.kind !== 'view' && o !== undefined ? { description: o.title } : {})}
        size="md"
        tallOnPhone
        isOpen={id !== undefined}
        onOpenChange={onOpenChange}
        isDismissable={!formPending}
        isKeyboardDismissDisabled={formPending}
        footer={
          <DrawerFooter
            mode={mode}
            can={detail?.can}
            state={o?.state}
            held={held}
            formPending={formPending}
            submitPending={actions.submit.isPending}
            approvePending={actions.approve.isPending}
            onCancelForm={toView}
            onEdit={() => open({ kind: 'edit' }, FOCUS_KEYS.edit)}
            onReturn={() => open({ kind: 'return' }, null)}
            onApprove={() => o !== undefined && actions.approve.mutate(o.id)}
            onSubmit={() => o !== undefined && actions.submit.mutate(o.id)}
            onReopen={() => o !== undefined && actions.changeState.mutate({ id: o.id, state: 'active' })}
            onConfirm={ask}
          />
        }
      >
        {shown === undefined ? null : (
          <DrawerBody
            read={read}
            detail={detail}
            mode={mode}
            onHop={onHop}
            onAlign={onAlign}
            keyResults={keyResults}
            onDone={mode.kind === 'return' ? () => onOpenChange(false) : toView}
            onPending={onPending}
          />
        )}
        {mode.kind === 'view' && confirm === null ? <Refusal error={actions.error} /> : null}
      </Drawer>
      <ConfirmDialog confirm={confirm} goalTitle={o?.title ?? ''} pending={actions.changeState.isPending || actions.removeKr.isPending} error={actions.confirmError} onConfirm={confirmed} onClose={() => setConfirm(null)} />
    </>
  );
}
