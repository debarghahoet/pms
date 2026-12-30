import type { WsPeopleAdminRow, WsPeopleState } from '@pms/contracts/api';
import { PEOPLE } from '../copy.ts';

/** What the actions need to know of a person. */
export interface ActionTarget {
  readonly id: string;
  readonly displayName: string;
  readonly state: WsPeopleState;
  readonly isAdmin: boolean;
  /** There is a Google sign-in an admin can reset. */
  readonly signInResettable?: boolean | undefined;
  /** False when they have no company address, so no invitation can reach or help them. */
  readonly canSignIn?: boolean | undefined;
}

export const asTarget = (row: WsPeopleAdminRow): ActionTarget => ({ id: row.id, displayName: row.displayName, state: row.state, isAdmin: row.isAdmin, signInResettable: row.signInResettable === true, canSignIn: row.canSignIn });

/** The actions that ask first, in a confirm dialog that names what happens. */
export type Confirmation = 'deactivate' | 'reactivate' | 'makeAdmin' | 'removeAdmin' | 'resetSignIn';

export const CONFIRM = {
  deactivate: PEOPLE.actions.deactivateConfirm,
  reactivate: PEOPLE.actions.reactivateConfirm,
  makeAdmin: PEOPLE.actions.makeAdminConfirm,
  removeAdmin: PEOPLE.actions.removeAdminConfirm,
  resetSignIn: PEOPLE.actions.resetSignInConfirm,
} as const;
