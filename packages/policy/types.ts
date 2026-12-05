// The policy contract's principal (08 §6.1), as WI-LL-08's session builds it. Layer 1: types only here;
// WI-LL-09 adds decide, the facts and the matrix beside it.
import type { AccessMode, Role } from '@pms/contracts/api';

export type { AccessMode, Role } from '@pms/contracts/api';

/** A granted role's scope (`role_grant.scope_kind` and `scope_json`): global has neither list. */
export interface RoleScope {
  readonly departments?: readonly string[];
  readonly programmes?: readonly string[];
}

export interface PrincipalRole {
  readonly role: Role;
  readonly scope: RoleScope;
  /** `role_grant.valid_to`: the last business day of the grant, or null (AZ-02). */
  readonly validTo: string | null;
}

/**
 * 08 §6.1. A signed-in principal is active or on notice: the per-request check (§8.3, AZ-11) ends any other
 * session before a principal exists, so H1's other states never reach `decide` from a session.
 */
export interface Principal {
  readonly personId: string;
  readonly status: 'active' | 'on_notice';
  readonly roles: readonly PrincipalRole[];
  /** The end of the 10-minute step-up window (§8.4), while it is open. */
  readonly stepUpUntil?: string;
  readonly sessionIdHash: string;
  readonly mode: AccessMode;
}
