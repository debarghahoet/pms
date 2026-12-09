import type { WsPeopleAdminRow, WsPeopleState } from '@pms/contracts/api';
import { PEOPLE } from '../copy.ts';

/** What the actions need to know of a person. */
export interface ActionTarget {
  readonly id: string;
  readonly displayName: string;
  readonly state: WsPeopleState;
  readonly isAdmin: boolean;
}

export const asTarget = (row: WsPeopleAdminRow): ActionTarget => ({ id: row.id, displayName: row.displayName, state: row.state, isAdmin: row.isAdmin });

/** The actions that ask first, in a confirm dialog that names what happens. */
export type Confirmation = 'deactivate' | 'reactivate' | 'makeAdmin' | 'removeAdmin';

export const CONFIRM = {
  deactivate: PEOPLE.actions.deactivateConfirm,
  reactivate: PEOPLE.actions.reactivateConfirm,
  makeAdmin: PEOPLE.actions.makeAdminConfirm,
  removeAdmin: PEOPLE.actions.removeAdminConfirm,
} as const;
