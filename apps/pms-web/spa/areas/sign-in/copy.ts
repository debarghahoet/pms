// SCR-01's words (09 §4.1, SCR-01; 08 §A4.9). Titles and bodies marked *(proposal)* have no text in 09 yet.
import type { SignInOutcome } from '@pms/contracts/api';
import { ROUTE_OUTCOMES } from '../../routing/routeOutcomes.ts';

/** The identity provider, named in one place (12 CMP-71: "the identity provider's ... names left to the build"). */
export const IDENTITY_PROVIDER = 'Google';

/** The name of every sign-in button while it checks the service and leaves for the provider (SCR-01 "Loading"). */
export const SIGNING_IN = 'Signing you in…';

/** SCR-01's microcopy, as a page: the title names it, the body is 09's sentence. */
export const SIGN_IN_PAGE = {
  title: 'Sign in',
  body: `Performance conversations, reviews and ratings. Sign in with your work ${IDENTITY_PROVIDER} account.`,
  action: `Sign in with ${IDENTITY_PROVIDER}`,
  // *(proposal)* a deployment still waiting for its OAuth client: the button is held, and this says why
  notSetUp: `${IDENTITY_PROVIDER} sign-in isn't set up here yet.`,
} as const;

/** What an outcome page offers: the sign-in again, under one of two names, or nothing to do now. */
export type OutcomeAction = 'different-account' | 'try-again' | null;

export const OUTCOME_ACTIONS = {
  'different-account': 'Try a different account',
  'try-again': 'Try again',
} as const satisfies Record<NonNullable<OutcomeAction>, string>;

/**
 * 09 §4.1's outcome pages, one per outcome the server sends to `/no-access?reason=` (and the persona sign-in's
 * refusals). 09's "[HR support contact]" has no value the build may write down before sign-in, so the bodies say
 * "HR support" until it has one. "Try a different account" runs sign-in again, where the provider asks which
 * account (AZ-06's `select_account`). A pause ends at 05:30 IST, so it offers nothing to press now (09 §3.10).
 */
export const OUTCOME_PAGES = {
  work_account: {
    title: `Use your work ${IDENTITY_PROVIDER} account`,
    body: `The PMS only accepts company ${IDENTITY_PROVIDER} accounts. Choose your work account and try again.`,
    action: 'different-account',
  },
  no_access: {
    title: "You don't have access to the PMS",
    body: "Your account isn't set up for the PMS. If you think it should be, contact HR support.",
    action: 'different-account',
  },
  pre_joining: {
    title: 'You can sign in from your joining date',
    body: 'Your PMS access starts on your joining date.',
    action: 'different-account',
  },
  suspended: { title: 'Your access is paused', body: 'Contact HR support.', action: 'different-account' },
  unmatched: {
    title: "We couldn't match your account",
    body: `Your ${IDENTITY_PROVIDER} account matches more than one record, or a different one from last time. HR has been told and will contact you.`,
    action: 'different-account',
  },
  locked: { ...ROUTE_OUTCOMES.maintenance, action: 'try-again' },
  paused: { ...ROUTE_OUTCOMES.paused, action: null },
  // *(proposal)* AZ-13: the state didn't match, the attempt expired, or the token exchange failed
  failed: { title: "Sign-in didn't finish", body: 'It was interrupted or took too long. Try again.', action: 'try-again' },
  // 08 §A4.9 (T-046)
  too_many_attempts: {
    title: 'Too many sign-in attempts',
    body: 'Too many sign-ins from this network in the last minute. Try again in a minute.',
    action: 'try-again',
  },
} as const satisfies Record<SignInOutcome, { title: string; body: string; action: OutcomeAction }>;

/** `/signed-out` (09 §3.2; UX-30: Back after sign-out shows this page) *(proposal: the text)*. */
export const SIGNED_OUT_PAGE = {
  title: "You're signed out",
  body: 'You can close this tab, or sign in again.',
  action: 'Sign in again',
} as const;

/** The step-up's title: 09 §4.1's dialog, and staging's persona step-up form (08 §A4.1a). */
export const STEP_UP_TITLE = "Confirm it's you";

/** `/session-ended`, until SessionDialog keeps the page in place (D84, CMP-56) *(proposal: the text)*. */
export const SESSION_ENDED_PAGE = {
  title: 'Your session ended',
  body: 'Sign in again to go back to the page you were on.',
  action: 'Sign in again',
} as const;

/**
 * The calm panel beside the sign-in card from 1024 px. Decoration: it is hidden from assistive technology, so nothing in
 * it is the page's content. Plain words, no product or company names.
 */
export const BRAND_PANEL = {
  tagline: 'Goals, conversations and reviews, in one calm place.',
  points: ['Goals that line up from the company to each person', 'Feedback that is kind and useful', 'Reviews that are clear and fair'],
} as const;
