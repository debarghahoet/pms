// The access vocabulary the SPA and the Worker share, as zod enums generated from ../enums.ts's lists (LL-07). The
// policy engine (WI-LL-09) uses the same values.
import { z } from 'zod';
import { ACCESS_MODE, PERSON_STATUS, ROLE, SESSION_VIA } from '../enums.ts';

/**
 * Granted roles: `role_grant.role` (08 §3) without `data_steward`, which D10 removes (08 §A1.1, §A4.2). It keeps
 * `tech_lead`, an approver slot for break-glass (AZ-83), which 08 §6.1's `Role` type lacks.
 */
export const Role = z.enum(ROLE);
export type Role = z.infer<typeof Role>;
/** Contracts (a)'s name for the list (merged in df22ed2), kept for code written against it. */
export const ROLES = ROLE;

/** The global access mode (AZ-21; `access_mode.mode`). */
export const AccessMode = z.enum(ACCESS_MODE);
export type AccessMode = z.infer<typeof AccessMode>;

/** How a session signed in (`session.via`, 08 §A1.9): `persona` only on staging (§A4.1a, WI-LL-55). */
export const SessionVia = z.enum(SESSION_VIA);
export type SessionVia = z.infer<typeof SessionVia>;

/** `person.status` for someone signed in: AZ-11 ends the session of anyone else (08 §8.3). */
export const SignedInStatus = z.enum(PERSON_STATUS).extract(['active', 'on_notice']);
export type SignedInStatus = z.infer<typeof SignedInStatus>;
