// Staging's persona sign-in: WI-LL-55's two routes (08 §A4.1a). They exist only when ENVIRONMENT is 'staging' and the
// PERSONA_ACCESS_CODE secret is present (guards 1 and 2); anywhere else both paths answer 404 NOT_FOUND, like any
// unknown /auth path. So PERSONA_ENDPOINTS stays out of API_ENDPOINTS: the route registry adds it only when guard 1
// holds, and only staging's SPA build calls it.
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { Role } from '../enums.ts';
import { ReturnPath, type SignInOutcome } from './auth.ts';
import type { Endpoint } from './http.ts';

/** The seed's persona areas, in the picker's order (08 §A4.1a, "The personas") *(proposal: the keys)*. */
export const PERSONA_TEAMS = ['tech', 'product', 'marketing', 'hr_and_admin', 'edge_cases'] as const;
export const PersonaTeam = z.enum(PERSONA_TEAMS);
export type PersonaTeam = z.infer<typeof PersonaTeam>;

/**
 * One persona on API-163's list; WI-LL-07 fixes the list in the seed. `label` is a role label, never a name (08 §13.3:
 * "Pod Manager B"), as long as a display name may be. `roles` are the granted roles the persona's person holds, often
 * none: a manager, reviewer, department head or pod member is one through the seeded relationships, which the label
 * names *(proposal)*. The person the persona signs in as stays on the server: the list carries no person id, and
 * API-164 takes the key, never an id.
 */
export const Persona = z.strictObject({
  key: Key,
  label: z.string().min(1).max(120),
  team: PersonaTeam,
  roles: z.array(Role).refine((rs) => new Set(rs).size === rs.length, 'each role once'),
});
export type Persona = z.infer<typeof Persona>;

/** API-163: the persona list, and whether staging's OAuth client is set up (`OIDC_CLIENT_SECRET` is present). */
export const PersonaList = z.strictObject({
  items: z.array(Persona).refine((ps) => new Set(ps.map((p) => p.key)).size === ps.length, 'each key once'),
  googleSignIn: z.boolean(),
});
export type PersonaList = z.infer<typeof PersonaList>;

export const PERSONA_SIGN_IN_MODES = ['login', 'step_up'] as const;
export const PersonaSignInMode = z.enum(PERSONA_SIGN_IN_MODES);
export type PersonaSignInMode = z.infer<typeof PersonaSignInMode>;

/**
 * API-164. `accessCode` is the PERSONA_ACCESS_CODE secret's value, typed or pasted at each sign-in and step-up. The
 * Worker compares SHA-256 digests in constant time and never logs or stores it. Any code of 1 to 256 characters is
 * well formed, so a wrong one of any such length gets the same `401 UNAUTHENTICATED`, and nothing reaches D1 (AZ-13).
 * `step_up` needs a persona session whose persona is `key` (08 §A4.1a, "Step-up for persona sessions"). `returnTo` is
 * where the SPA goes after the 204, checked as API-001's `return` is; the server doesn't redirect *(proposal)*.
 */
export const PersonaSignInBody = z.strictObject({
  key: Key,
  accessCode: z.string().min(1).max(256),
  mode: PersonaSignInMode,
  returnTo: ReturnPath.optional(),
});
export type PersonaSignInBody = z.infer<typeof PersonaSignInBody>;

/**
 * API-164's refusals once the code matches: the persona's person fails 08 §8.2's eligibility check (AZ-11), and the
 * SPA shows the outcome page they would get at Google (09 §4.1). They answer `403 FORBIDDEN` with this as `details`
 * *(proposal)*. The global lock and the daily quota keep their own codes, MAINTENANCE and QUOTA_EXHAUSTED (08 §7.2),
 * and the sign-in limit its `429 RATE_LIMITED` (§A4.9).
 */
export const PERSONA_REFUSALS = ['no_access', 'pre_joining', 'suspended'] as const satisfies readonly SignInOutcome[];
export const PersonaRefusal = z.strictObject({ outcome: z.enum(PERSONA_REFUSALS) });
export type PersonaRefusal = z.infer<typeof PersonaRefusal>;

/**
 * Where API-004 sends a persona session's step-up instead of Google: SCR-01's persona step-up form, which shows the
 * session's persona with no choice and asks for the access code (08 §A4.1a) *(proposal: the path and its query)*.
 * API-004 fills `persona` from the session and passes its own `return` on.
 */
export const PERSONA_STEP_UP_PATH = '/sign-in/step-up';
export const PersonaStepUpQuery = z.strictObject({ persona: Key, return: ReturnPath.optional() });

/** The audit action of a persona sign-in or step-up: never `auth.sign_in`, so it can't be read as Google's (§A4.1a). */
export const PERSONA_SIGN_IN_AUDIT_ACTION = 'auth.persona_sign_in';
/** Its `details_json`: the persona's key and the mode, nothing else (AZ-103). */
export const PersonaSignInAuditDetails = z.strictObject({ persona: Key, mode: PersonaSignInMode });
export type PersonaSignInAuditDetails = z.infer<typeof PersonaSignInAuditDetails>;

/** Both answer `429 RATE_LIMITED` over `RL_SIGNIN`'s limit, with nothing written (08 §A4.1, T-046). */
export const PERSONA_ENDPOINTS = {
  'API-163': { id: 'API-163', method: 'GET', path: '/auth/personas', response: PersonaList, stagingOnly: true },
  'API-164': { id: 'API-164', method: 'POST', path: '/auth/persona', body: PersonaSignInBody, response: 'no_content', stagingOnly: true },
} as const satisfies Record<string, Endpoint>;
