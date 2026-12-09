// Sign-in, step-up, sign-out and access suspension: WI-LL-08's routes (08 §7.3, §8; AZ-06 to AZ-27).
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { type Endpoint, Id } from './http.ts';

/**
 * Where sign-in returns to: a same-origin path, starting with '/' but not '//' (08 §8.2). Backslashes, whitespace
 * and control characters are refused as well, because browsers read '/\host' as '//host'. 512 characters is a
 * proposal: the path travels in the sealed `__Host-pms_auth` cookie (08 §8.1).
 */
export const ReturnPath = z
  .string()
  .max(512)
  .regex(/^\/(?![/\\])[^\\\s\p{Cc}]*$/u, 'a path on this site, starting with a single /');

/** API-001. Without `return`, sign-in lands on Home (`/home`). */
export const LoginQuery = z.strictObject({ return: ReturnPath.optional() });
/** API-004: as API-001, for a fresh sign-in within the session (08 §8.4). */
export const StepUpQuery = z.strictObject({ return: ReturnPath.optional() });

/**
 * API-002: the identity provider's redirect. It carries either `code` or, when the person cancels, `error`, and it
 * adds parameters of its own (scope, authuser and others), so unknown keys are dropped rather than refused.
 */
export const CallbackQuery = z
  .object({
    state: z.string().min(1).max(512),
    code: z.string().min(1).max(2048).optional(),
    error: z.string().min(1).max(256).optional(),
  })
  .refine((q) => (q.code === undefined) !== (q.error === undefined), { message: 'exactly one of code and error' });

/**
 * Why a sign-in ended without a session: the outcome pages of 09 §4.1 (SCR-01), and 08 §A4.9's for the sign-in limit.
 * The callback sends the browser to `NO_ACCESS_PATH?reason=<outcome>` *(proposal)*; 09 §3.2 lists `/no-access` as a
 * public route. Several refusals share one outcome so the page never reveals more than it should.
 */
export const SIGN_IN_OUTCOMES = {
  work_account: 'AZ-08: a personal account or a domain not allowed; 08 §8.2 hd and email_verified',
  no_access: 'AZ-11, D51: unknown, exited or no access basis, one page so it never reveals employment status',
  pre_joining: 'AE-17: the joining date is still ahead',
  suspended: 'AZ-20: the kill switch',
  unmatched: "AZ-12: 08 §8.2's identity_ambiguous and email_mismatch",
  locked: 'AZ-21: the global mode is locked',
  paused: 'UX-33, 07 §12.5: the daily quota is reached',
  failed: 'AZ-13: the sign-in did not finish (state, an expired attempt, or the token exchange)',
  too_many_attempts: "T-046, D60, 08 §A4.9: over RL_SIGNIN's limit, API-001 and API-002 redirect here, not a bare 429",
} as const;
export type SignInOutcome = keyof typeof SIGN_IN_OUTCOMES;
export const SignInOutcome = z.enum(Object.keys(SIGN_IN_OUTCOMES) as [SignInOutcome, ...SignInOutcome[]]);
export const NO_ACCESS_PATH = '/no-access';
export const NoAccessQuery = z.strictObject({ reason: SignInOutcome });

/** A person in the path, by id. */
export const PersonParams = z.strictObject({ id: Id });
/**
 * API-076 to API-078 take a reason code. 08 lists no codes for them yet, so any key-shaped code is accepted until
 * one is agreed.
 */
export const ReasonBody = z.strictObject({ reasonCode: Key });

export const AUTH_ENDPOINTS = {
  'API-001': { id: 'API-001', method: 'GET', path: '/auth/login', query: LoginQuery, response: 'redirect' },
  'API-002': { id: 'API-002', method: 'GET', path: '/auth/callback', query: CallbackQuery, response: 'redirect' },
  'API-003': { id: 'API-003', method: 'POST', path: '/auth/logout', response: 'no_content' },
  'API-004': { id: 'API-004', method: 'GET', path: '/auth/step-up', query: StepUpQuery, response: 'redirect' },
  'API-076': { id: 'API-076', method: 'POST', path: '/api/v1/people/:id/kill-switch', params: PersonParams, body: ReasonBody, response: 'no_content' },
  'API-077': { id: 'API-077', method: 'POST', path: '/api/v1/people/:id/lift-suspension', params: PersonParams, body: ReasonBody, response: 'no_content' },
  'API-078': { id: 'API-078', method: 'POST', path: '/api/v1/people/:id/revoke-sessions', params: PersonParams, body: ReasonBody, response: 'no_content' },
} as const satisfies Record<string, Endpoint>;
