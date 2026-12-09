// The session's rules (08 §8.2, §8.3; AZ-11, AZ-13 to AZ-15): its limits, the per-request check and the
// principal a request carries. Pure: the instant is an argument and the row arrives as D1 returned it.
import { AccessMode as ACCESS_MODE, ROLES, type SessionVia } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import { addMs, type IsoInstant, isIsoInstant, istDate } from '@pms/platform/time';
import type { AccessMode, Principal, PrincipalRole, Role, RoleScope } from '@pms/policy';
import { ineligibility, type PersonState } from './eligibility.ts';

export const IDLE_PRIVILEGED_S = 900;
export const IDLE_STANDARD_S = 1800;
export const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
/** Last activity is written at most once in 5 minutes (AZ-14); the idle limit is accurate to that. */
export const TOUCH_AFTER_MS = 5 * 60 * 1000;
/** A step-up is good for 10 minutes (§8.4, 09 SCR-01). */
export const STEP_UP_MS = 10 * 60 * 1000;
export const MAX_SESSIONS = 5;

export type IdleLimit = typeof IDLE_PRIVILEGED_S | typeof IDLE_STANDARD_S;
export type { SessionVia } from '@pms/contracts/api';

const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(ROLES);
const MODES: ReadonlySet<string> = new Set<string>(ACCESS_MODE.options);

/** The principal of a signed-in request: 08 §6.1's, with what the session and the audit writer need. */
export interface SessionPrincipal extends Principal {
  /**
   * Set while an admin views the app as this person (`ws_view_as`, API-347): then `personId`, `personRef`, `status` and
   * `roles` above are the VIEWED person's, so every check made on the principal answers as them, and the session fields
   * below (`via`, `privileged`, the times, the hash) are still the admin's own session's. Who is really signed in is here.
   */
  readonly viewAs?: ViewAs;
  /** The person's `person_ref`: the actor of every audit event this request writes (AZ-105). */
  readonly personRef: string;
  readonly via: SessionVia;
  readonly privileged: boolean;
  readonly idleLimitSeconds: IdleLimit;
  readonly createdAt: IsoInstant;
  readonly absoluteExpiresAt: IsoInstant;
  /** When the server ends the session if nothing else arrives: the stored last activity plus the idle limit. */
  readonly idleEndsAt: IsoInstant;
  readonly stepUpAt: IsoInstant | null;
}

/** The admin behind a principal that is viewing as someone else. The reference is the audit actor of stop and sign-out. */
export interface ViewAs {
  readonly adminPersonId: string;
  readonly adminPersonRef: string;
  readonly adminDisplayName: string;
  readonly startedAt: IsoInstant;
  readonly expiresAt: IsoInstant;
}

export function idleLimitFor(privileged: boolean): IdleLimit {
  return privileged ? IDLE_PRIVILEGED_S : IDLE_STANDARD_S;
}

/** One row of the §8.3 load (dal/session.ts). */
export interface SessionRow {
  readonly personId: string;
  readonly personRef: string | null;
  readonly createdAt: IsoInstant;
  readonly lastActivityAt: IsoInstant;
  readonly absoluteExpiresAt: IsoInstant;
  readonly idleLimitS: IdleLimit;
  readonly privileged: boolean;
  readonly stepUpAt: IsoInstant | null;
  readonly via: SessionVia;
  readonly person: PersonState;
  readonly roles: readonly PrincipalRole[];
  readonly mode: AccessMode;
}

function bad(): AppError {
  return new AppError('INTERNAL', { reason: 'session_row_invalid' });
}

function instant(v: unknown): IsoInstant {
  if (typeof v !== 'string' || !isIsoInstant(v)) throw bad();
  return v;
}

function textOrNull(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') throw bad();
  return v;
}

function flag(v: unknown): boolean {
  if (v === 0 || v === 1) return v === 1;
  throw bad();
}

function ids(v: unknown): readonly string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw bad();
  return v as string[];
}

/** `role_grant` rows as the load's json_group_array returns them. A role this build doesn't know grants nothing. */
export function parseRoles(json: unknown): PrincipalRole[] {
  if (typeof json !== 'string') throw bad();
  const items: unknown = JSON.parse(json);
  if (!Array.isArray(items)) throw bad();
  const roles: PrincipalRole[] = [];
  for (const item of items as Record<string, unknown>[]) {
    if (typeof item !== 'object' || item === null || typeof item.role !== 'string' || !KNOWN_ROLES.has(item.role)) continue;
    const list = ids(item.scope);
    const scope: RoleScope =
      item.scopeKind === 'departments' ? { departments: list } : item.scopeKind === 'programme' ? { programmes: list } : {};
    roles.push({ role: item.role as Role, scope, validTo: textOrNull(item.validTo ?? null) });
  }
  return roles;
}

/** Checks the load's row field by field: D1 returns `unknown`, and a malformed row is a bug, never a session. */
export function sessionRow(raw: unknown): SessionRow {
  if (typeof raw !== 'object' || raw === null) throw bad();
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.person_id)) throw bad();
  const idle = r.idle_limit_s;
  if (idle !== IDLE_PRIVILEGED_S && idle !== IDLE_STANDARD_S) throw bad();
  const via = r.via;
  if (via !== 'google' && via !== 'persona') throw bad();
  const mode = r.mode ?? 'normal'; // no access_mode row yet: the system starts normal
  if (typeof mode !== 'string' || !MODES.has(mode)) throw bad();
  const ref = r.person_ref ?? null;
  if (ref !== null && !isUuid(ref)) throw bad();
  if (typeof r.status !== 'string') throw bad();
  return {
    personId: r.person_id,
    personRef: ref,
    createdAt: instant(r.created_at),
    lastActivityAt: instant(r.last_activity_at),
    absoluteExpiresAt: instant(r.absolute_expires_at),
    idleLimitS: idle,
    privileged: flag(r.privileged),
    stepUpAt: r.step_up_at === null ? null : instant(r.step_up_at),
    via,
    person: { status: r.status, suspended: flag(r.suspended), joinedOn: textOrNull(r.joined_on), exitedOn: textOrNull(r.exited_on) },
    roles: parseRoles(r.roles),
    mode: mode as AccessMode,
  };
}

export type SessionCheck =
  | { readonly ok: true; readonly touch: boolean }
  | { readonly ok: false; readonly reason: 'absolute' | 'idle' | 'ineligible' };

/** §8.3's table, after the row was found: expired, idle or ineligible ends it; otherwise maybe touch last activity. */
export function checkSession(row: SessionRow, now: IsoInstant): SessionCheck {
  const t = Date.parse(now);
  if (t > Date.parse(row.absoluteExpiresAt)) return { ok: false, reason: 'absolute' };
  const idleMs = t - Date.parse(row.lastActivityAt);
  if (idleMs > row.idleLimitS * 1000) return { ok: false, reason: 'idle' };
  if (ineligibility(row.person, istDate(now)) !== null) return { ok: false, reason: 'ineligible' };
  return { ok: true, touch: idleMs >= TOUCH_AFTER_MS };
}

/** The request's principal from a row that passed `checkSession`; `touched` says last activity is now `now`. */
export function principalOf(row: SessionRow, sessionIdHash: string, now: IsoInstant, touched: boolean): SessionPrincipal {
  if (row.personRef === null) throw new AppError('INTERNAL', { reason: 'person_ref_missing' });
  const status = row.person.status;
  if (status !== 'active' && status !== 'on_notice') throw bad(); // checkSession refused every other status
  const stepUpUntil = row.stepUpAt === null ? null : addMs(row.stepUpAt, STEP_UP_MS);
  const open = stepUpUntil !== null && Date.parse(now) < Date.parse(stepUpUntil);
  return {
    personId: row.personId,
    personRef: row.personRef,
    status,
    roles: row.roles,
    ...(open ? { stepUpUntil } : {}),
    sessionIdHash,
    mode: row.mode,
    via: row.via,
    privileged: row.privileged,
    idleLimitSeconds: row.idleLimitS,
    createdAt: row.createdAt,
    absoluteExpiresAt: row.absoluteExpiresAt,
    idleEndsAt: addMs(touched ? now : row.lastActivityAt, row.idleLimitS * 1000),
    stepUpAt: row.stepUpAt,
  };
}

/** The row `ws_view_as` holds for a session in force, with the viewed person's state and roles (dal/session.ts's VIEW_AS). */
export interface ViewAsRow {
  readonly personId: string;
  readonly personRef: string;
  readonly adminDisplayName: string;
  readonly startedAt: IsoInstant;
  readonly expiresAt: IsoInstant;
  readonly person: PersonState;
  readonly roles: readonly PrincipalRole[];
}

/** Checks the view-as load's row field by field, as `sessionRow` does. */
export function viewAsRow(raw: unknown): ViewAsRow {
  if (typeof raw !== 'object' || raw === null) throw bad();
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.person_id) || !isUuid(r.person_ref) || typeof r.admin_name !== 'string' || typeof r.status !== 'string') throw bad();
  return {
    personId: r.person_id,
    personRef: r.person_ref,
    adminDisplayName: r.admin_name,
    startedAt: instant(r.started_at),
    expiresAt: instant(r.expires_at),
    person: { status: r.status, suspended: flag(r.suspended), joinedOn: textOrNull(r.joined_on), exitedOn: textOrNull(r.exited_on) },
    roles: parseRoles(r.roles),
  };
}

/** Whether the admin's own grants allow viewing as someone: the hr_admin role. */
export function mayViewAs(admin: SessionRow): boolean {
  return admin.roles.some((g) => g.role === 'hr_admin');
}

/**
 * The principal while an admin views as `target`: their person, reference, status and roles, none of the admin's powers
 * and no step-up (a step-up is the admin's own). The session's fields stay the admin's session's. Null when the viewed
 * person may not hold a session today (they left, were suspended): then nothing is swapped and the admin is themselves.
 */
export function viewingPrincipal(admin: SessionPrincipal, adminRow: SessionRow, target: ViewAsRow, now: IsoInstant): SessionPrincipal | null {
  if (!mayViewAs(adminRow) || adminRow.personRef === null) return null;
  if (Date.parse(target.expiresAt) <= Date.parse(now) || ineligibility(target.person, istDate(now)) !== null) return null;
  const status = target.person.status;
  if (status !== 'active' && status !== 'on_notice') return null;
  const { stepUpUntil, ...session } = admin;
  void stepUpUntil;
  return {
    ...session,
    personId: target.personId,
    personRef: target.personRef,
    status,
    roles: target.roles,
    viewAs: {
      adminPersonId: admin.personId,
      adminPersonRef: admin.personRef,
      adminDisplayName: target.adminDisplayName,
      startedAt: target.startedAt,
      expiresAt: target.expiresAt,
    },
  };
}
