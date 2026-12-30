import type { MenuAction } from '@pms/ui';
import { PRODUCT } from '../../../routing/product.ts';
import { PEOPLE } from '../copy.ts';
import type { ActionTarget, Confirmation } from './model.ts';

export interface MenuHandlers {
  edit: (person: ActionTarget) => void;
  resend: (person: ActionTarget) => void;
  copy: () => void;
  confirm: (kind: Confirmation, person: ActionTarget) => void;
}

/**
 * The menu's items for a person: those that make sense for their state. While viewing as someone, every write is
 * listed but off, with the reason; an admin cannot deactivate themselves, with that reason.
 */
export function personMenuItems(person: ActionTarget, { viewOnly, selfId }: { viewOnly: boolean; selfId: string }, on: MenuHandlers): MenuAction[] {
  const write = viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  const out: MenuAction[] = [];
  if (person.state !== 'deactivated') out.push({ id: 'edit', label: PEOPLE.actions.edit, ...write, onAction: () => on.edit(person) });
  if (person.state === 'invited') {
    // without a company address a send is always refused, and the copied words ask for a sign-in they don't have
    const noAddress = person.canSignIn === false ? { disabledReason: PEOPLE.actions.noAddress } : {};
    out.push({ id: 'resend', label: PEOPLE.actions.resend, ...noAddress, ...write, onAction: () => on.resend(person) });
    out.push({ id: 'copy', label: PEOPLE.actions.copy, ...noAddress, onAction: on.copy });
  }
  if (person.state === 'deactivated') {
    out.push({ id: 'reactivate', label: PEOPLE.actions.reactivate, ...write, onAction: () => on.confirm('reactivate', person) });
    return out;
  }
  if (PRODUCT === 'pilot' && person.signInResettable === true) {
    out.push({ id: 'resetSignIn', label: PEOPLE.actions.resetSignIn, ...write, onAction: () => on.confirm('resetSignIn', person) });
  }
  const role: Confirmation = person.isAdmin ? 'removeAdmin' : 'makeAdmin';
  out.push({ id: role, label: person.isAdmin ? PEOPLE.actions.removeAdmin : PEOPLE.actions.makeAdmin, ...write, onAction: () => on.confirm(role, person) });
  out.push({
    id: 'deactivate',
    label: PEOPLE.actions.deactivate,
    tone: 'danger',
    ...(viewOnly ? { disabledReason: PEOPLE.viewOnly } : person.id === selfId ? { disabledReason: PEOPLE.actions.deactivateSelf } : {}),
    onAction: () => on.confirm('deactivate', person),
  });
  return out;
}
