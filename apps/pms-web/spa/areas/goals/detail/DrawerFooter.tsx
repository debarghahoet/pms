// The goal drawer's footer: the form's Cancel and submit while in a form; otherwise Close, the "More" menu of state changes,
// and the actions the server says this person may take (Edit, Return, Approve, Submit for approval). While viewing as
// someone, every write is disabled with the reason, never hidden.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Button, Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { GOALS } from '../copy.ts';
import { FORM_ID } from '../forms/shared.ts';
import { FOCUS_KEYS } from './focus.ts';
import { type Confirm, type Mode, submitLabels } from './mode.ts';

export interface DrawerFooterProps {
  mode: Mode;
  /** The goal's `can` and state, once it is read. */
  can: WsOkrObjectiveDetail['can'] | undefined;
  state: WsOkrObjectiveDetail['objective']['state'] | undefined;
  /** A form's write is running. */
  formPending: boolean;
  submitPending: boolean;
  approvePending: boolean;
  onCancelForm: () => void;
  onEdit: () => void;
  onReturn: () => void;
  onApprove: () => void;
  onSubmit: () => void;
  onReopen: () => void;
  onConfirm: (what: Exclude<Confirm, null | { removeKr: unknown }>) => void;
}

export function DrawerFooter({ mode, can, state, formPending, submitPending, approvePending, onCancelForm, onEdit, onReturn, onApprove, onSubmit, onReopen, onConfirm }: DrawerFooterProps): ReactNode {
  const viewOnly = useViewOnly();
  if (mode.kind !== 'view') {
    const [label, pendingLabel] = submitLabels(mode);
    return (
      <>
        <Button onPress={onCancelForm}>{GOALS.cancel}</Button>
        <Button variant="primary" type="submit" form={FORM_ID} isPending={formPending} pendingLabel={pendingLabel} {...viewOnlyProps(viewOnly)}>
          {label}
        </Button>
      </>
    );
  }
  // while viewing as someone every item says why it can't be chosen (the server would refuse the write)
  const lock = viewOnly ? { disabledReason: GOALS.viewOnly } : {};
  const items = [
    ...(state === 'active' ? [{ id: 'close', label: GOALS.actions.close, ...lock }] : []),
    ...(state === 'closed' ? [{ id: 'reopen', label: GOALS.actions.reopen, ...lock }] : []),
    ...(state === 'draft' ? [{ id: 'withdraw', label: GOALS.actions.withdraw, tone: 'danger' as const, ...lock }] : [{ id: 'cancel', label: GOALS.actions.cancelGoal, tone: 'danger' as const, ...lock }]),
  ];
  return (
    <>
      <Button slot="close" data-footer-lead>{GOALS.close}</Button>
      {can?.changeState === true ? (
        <Menu label={GOALS.actions.more} items={items} align="end" onAction={(action) => (action === 'reopen' ? onReopen() : onConfirm(action === 'close' ? 'close' : action === 'withdraw' ? 'withdraw' : 'cancel'))} />
      ) : null}
      {can?.edit === true ? (
        <Button data-focus-key={FOCUS_KEYS.edit} onPress={onEdit} {...viewOnlyProps(viewOnly)}>
          {GOALS.actions.edit}
        </Button>
      ) : null}
      {can?.decide === true ? (
        <>
          <Button onPress={onReturn} {...viewOnlyProps(viewOnly)}>
            {GOALS.approvals.returnIt}
          </Button>
          <Button variant="primary" isPending={approvePending} pendingLabel={GOALS.confirm.working} onPress={onApprove} {...viewOnlyProps(viewOnly)}>
            {GOALS.approvals.approve}
          </Button>
        </>
      ) : null}
      {can?.submit === true ? (
        <Button variant="primary" isPending={submitPending} pendingLabel={GOALS.actions.submitting} onPress={onSubmit} {...viewOnlyProps(viewOnly)}>
          {GOALS.actions.submit}
        </Button>
      ) : null}
    </>
  );
}
