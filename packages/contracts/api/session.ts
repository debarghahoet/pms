// The session bootstrap (API-005): who is signed in, what they may open, and every flag the shell needs at load
// (08 §7.3, §8.3; 09 §3.1, §3.8; 12 LS-5, CMP-56, CMP-65).
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { AccessMode, Role, SessionVia } from '../enums.ts';
import { Capability } from './capabilities.ts';
import { BusinessDate, type Endpoint, Id, Instant } from './http.ts';

/** `person.display_name`: 1 to 120 characters (08 §3). */
export const DisplayName = z.string().min(1).max(120);
/** A programme's `title` in its definition (08 §4). */
const ProgrammeTitle = z.string().min(1).max(80);

/** A role the person holds today, with its end date for the person menu (09 §3.1, AZ-02). */
export const RoleHeld = z.strictObject({ role: Role, validTo: BusinessDate.nullable() });

/**
 * 08 §7.3's "flags": the person's server-side UI flags (`person_pref`, 09 Handback d). API-011 updates them.
 * `guideSeen` maps a programme id to the guide version last seen, for the "Guide updated" banner.
 */
export const Prefs = z.strictObject({
  firstRunSeen: z.boolean(),
  guideSeen: z.record(Id, z.int().min(1)),
});
export type Prefs = z.infer<typeof Prefs>;

/** Planned maintenance (`maintenance_mode`, API-084): a template key, never free text. */
export const MaintenanceNotice = z.strictObject({ from: Instant, to: Instant, code: Key });

/**
 * The other banners the shell renders at route render, before the page's content (12 LS-5; 09 §3.8). 11 Handback c
 * puts them in this payload *(inferred)*, so each is optional for the server and defaults to "none" for the SPA.
 */
export const Banners = z.strictObject({
  /** Delegations in which the person is the delegate (AZ-68, H7). */
  actingFor: z.array(z.strictObject({ delegationId: Id, delegatorName: DisplayName, validTo: BusinessDate })).default([]),
  /** On notice while holding a granted role, which is suspended (AZ-19). */
  rolesPaused: z.boolean().default(false),
  /** An audited hot-fix to an open cycle of the person's programme (BR-10). */
  hotfixes: z.array(z.strictObject({ programmeId: Id, programmeTitle: ProgrammeTitle, on: BusinessDate })).default([]),
  /** A guide version the person hasn't seen yet (BR-12); dismissing it sets `guideSeen` through API-011. */
  guidesUpdated: z.array(z.strictObject({ programmeId: Id, programmeTitle: ProgrammeTitle, seq: z.int().min(1) })).default([]),
  /** "Back after a pause", for 2 working days after one (07 §12.5, D66). */
  pause: z.strictObject({ from: Instant, to: Instant }).nullable().default(null),
});

/**
 * API-005. 08 §7.3 lists person, roles, flags, mode, notice and `stepUpUntil`, and §A4.1a adds `via`. Added here: the
 * session's limits, which SessionDialog's warnings need (12 CMP-56; AZ-13, AZ-14), the capabilities, and the banners.
 * The work email is left out: the shell doesn't show it.
 */
export const Session = z.strictObject({
  person: z.strictObject({ id: Id, displayName: DisplayName, status: z.enum(['active', 'on_notice']) }),
  /** `session.via`: for `persona`, STEP_UP_REQUIRED opens the persona step-up instead of Google's (§A4.1a, §A4.9). */
  via: SessionVia,
  roles: z.array(RoleHeld).max(50),
  prefs: Prefs,
  mode: AccessMode,
  notice: MaintenanceNotice.nullable(),
  /** The end of the 10-minute step-up window (08 §8.4), if one is open. */
  stepUpUntil: Instant.nullable(),
  /** 900 for a privileged session, 1800 otherwise (08 §8.2). */
  idleLimitSeconds: z.union([z.literal(900), z.literal(1800)]),
  /** Sign-in plus 8 hours (08 §8.2). */
  absoluteExpiresAt: Instant,
  capabilities: z.array(Capability).refine((cs) => new Set(cs).size === cs.length, 'each capability once'),
  banners: Banners.prefault({}),
});
export type Session = z.infer<typeof Session>;

export const SESSION_ENDPOINTS = {
  'API-005': { id: 'API-005', method: 'GET', path: '/api/v1/session', response: Session },
} as const satisfies Record<string, Endpoint>;
