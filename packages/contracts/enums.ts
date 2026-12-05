// Enums the SPA and the Worker share (08 §2.1). The policy engine (WI-LL-09) uses the same values.
import { z } from 'zod';

/**
 * Granted roles: `role_grant.role` (08 §3) without `data_steward`, which D10 removes (08 §A1.1, §A4.2). It keeps
 * `tech_lead`, an approver slot for break-glass (AZ-83), which 08 §6.1's `Role` type lacks.
 */
export const ROLES = ['hr_admin', 'hrbp', 'programme_owner', 'leadership_viewer', 'system_admin', 'hr_sponsor', 'tech_lead'] as const;
export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

/** The global access mode (AZ-21; `access_mode.mode`). */
export const AccessMode = z.enum(['normal', 'read_only', 'locked']);
export type AccessMode = z.infer<typeof AccessMode>;

/** How a session signed in (`session.via`, 08 §A1.9): `persona` only on staging (§A4.1a, WI-LL-55). */
export const SESSION_VIA = ['google', 'persona'] as const;
export const SessionVia = z.enum(SESSION_VIA);
export type SessionVia = z.infer<typeof SessionVia>;
