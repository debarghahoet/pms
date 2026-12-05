import {
  NO_ACCESS_PATH,
  PERSONA_STEP_UP_PATH,
  PersonaStepUpQuery,
  ReturnPath,
  SignInOutcome,
} from '@pms/contracts/api';
import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { NOT_FOUND_TITLE } from '../../routing/routeOutcomes.ts';
import { publicLayout } from '../../routing/shell.tsx';
import { OUTCOME_PAGES, SESSION_ENDED_PAGE, SIGNED_OUT_PAGE, SIGN_IN_PAGE, STEP_UP_TITLE } from './copy.ts';
import { prepareStaging } from './staging.ts';

const SignInPage = lazyPage(() => import('./pages.tsx'), 'SignInPage');
const NoAccessPage = lazyPage(() => import('./pages.tsx'), 'NoAccessPage');
const SignedOutPage = lazyPage(() => import('./pages.tsx'), 'SignedOutPage');
const SessionEndedPage = lazyPage(() => import('./pages.tsx'), 'SessionEndedPage');

/**
 * `?return=`: the page to come back to. One the contract refuses is dropped, so sign-in lands on My tasks (08 §8.2).
 * A validator sets each of its keys, `undefined` when it refuses the value: the router merges the address's own
 * search under what the validator returns, so a key left out would reach the page unchecked.
 */
function returnSearch(search: Record<string, unknown>): { return?: string | undefined } {
  const parsed = ReturnPath.safeParse(search.return);
  return { return: parsed.success ? parsed.data : undefined };
}

const signInRoute = createRoute({
  getParentRoute: () => publicLayout,
  path: '/sign-in',
  validateSearch: returnSearch,
  staticData: { title: SIGN_IN_PAGE.title },
  loader: ({ context }) => prepareStaging(context), // nothing outside staging
  component: SignInPage,
});

const noAccessRoute = createRoute({
  getParentRoute: () => publicLayout,
  path: NO_ACCESS_PATH,
  // An unknown reason is `failed`; the page never echoes what the address says.
  validateSearch: (search: Record<string, unknown>): { reason: SignInOutcome } => {
    const parsed = SignInOutcome.safeParse(search.reason);
    return { reason: parsed.success ? parsed.data : 'failed' };
  },
  staticData: { titleFromSearch: (search: { reason: SignInOutcome }) => OUTCOME_PAGES[search.reason].title },
  component: NoAccessPage,
});

const signedOutRoute = createRoute({
  getParentRoute: () => publicLayout,
  path: '/signed-out',
  staticData: { title: SIGNED_OUT_PAGE.title },
  component: SignedOutPage,
});

const sessionEndedRoute = createRoute({
  getParentRoute: () => publicLayout,
  path: '/session-ended',
  validateSearch: returnSearch,
  staticData: { title: SESSION_ENDED_PAGE.title },
  component: SessionEndedPage,
});

/**
 * The persona step-up form, where API-004 sends a persona session's step-up (08 §A4.1a). Only staging's build has the
 * route: in production the path is any unknown one, like the server's 404 for the persona routes (guard 2).
 */
function stagingRoutes() {
  if (import.meta.env.MODE === 'staging') {
    return [
      createRoute({
        getParentRoute: () => publicLayout,
        path: PERSONA_STEP_UP_PATH,
        validateSearch: (search: Record<string, unknown>): { persona?: string | undefined; return?: string | undefined } => {
          const persona = PersonaStepUpQuery.shape.persona.safeParse(search.persona);
          return { persona: persona.success ? persona.data : undefined, ...returnSearch(search) };
        },
        staticData: { titleFromSearch: (search: { persona?: string }) => (search.persona ? STEP_UP_TITLE : NOT_FOUND_TITLE) },
        loader: ({ context }) => prepareStaging(context),
        component: lazyPage(() => import('./personas.tsx'), 'PersonaStepUpPage'),
      }),
    ];
  }
  return [];
}

/** SCR-01 (09 §3.2): public, under AppShell's minimal frame. Its pages are one chunk; staging's persona pages another. */
export const signInArea = {
  id: 'sign-in',
  routes: [signInRoute, noAccessRoute, signedOutRoute, sessionEndedRoute, ...stagingRoutes()],
  prefetch: SignInPage.preload,
} as const satisfies Area;
