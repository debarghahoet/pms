import { ApiErrorCode, Id, type RecordFull } from '@pms/contracts/api';
import { createRoute, notFound, redirect } from '@tanstack/react-router';
import { ApiError } from '../../apiClient.ts';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { AMEND, CHECKIN } from './copy.ts';
import { arriveAtRecord, showNext, startCheckin, versionQuery } from './queries.ts';

// One chunk for the three pages (D80).
const StartPage = lazyPage(() => import('./pages.tsx'), 'StartPage');
const RecordPage = lazyPage(() => import('./pages.tsx'), 'RecordPage');
const AmendPage = lazyPage(() => import('./pages.tsx'), 'AmendPage');

/** Every id in a URL is an opaque UUID (09 §3.2): anything else is a bad link, "Page not found" (UX-16). */
function idOrNotFound(value: string): string {
  if (!Id.safeParse(value).success) throw notFound();
  return value;
}

/**
 * Why the editor won't open (09 SCR-04 "Waived"; 09 §9.5 "Window closed"). AG-06's API-012 answers `not_startable`
 * for every assignment that isn't pending, a waived one included, so "waived" waits for a guard of its own.
 */
export type EditorClosed = 'waived' | 'window' | 'other';

function closedBy(error: unknown): EditorClosed | null {
  if (!(error instanceof ApiError) || error.kind !== 'rejected') return null;
  if (error.code === ApiErrorCode.enum.WINDOW_CLOSED) return 'window';
  if (error.code !== ApiErrorCode.enum.CONFLICT_STATE) return null;
  const guard = (error.details as { guard?: unknown } | null)?.guard;
  return guard === 'waived' ? 'waived' : 'other';
}

/** `?v=2`: an earlier version (09 §3.2). Every key is set, so a refused value never reaches the page (router.test). */
function versionSearch(search: Record<string, unknown>): { v?: number | undefined } {
  const v = typeof search.v === 'string' ? Number(search.v) : search.v;
  return { v: typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9999 ? v : undefined };
}

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.

/**
 * SCR-04's entry from a task (09 §3.2 `/check-ins/:assignmentId/edit`): API-012 starts the assignment, and the draft
 * opens at its record's address, where a reload or a later visit finds it (a started assignment can't start again).
 * The page shows only when the editor won't open.
 */
export const startRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$assignmentId/edit',
  staticData: { title: CHECKIN },
  loader: {
    handler: async ({ context, params }) => {
      const assignmentId = idOrNotFound(params.assignmentId);
      let record: RecordFull;
      try {
        record = await startCheckin(context.api, assignmentId);
      } catch (error) {
        const closed = closedBy(error);
        if (closed) return { closed };
        throw error;
      }
      showNext(context.queryClient, record);
      throw redirect({ to: '/check-ins/$recordId', params: { recordId: record.id }, replace: true });
    },
    staleReloadMode: 'blocking', // a return waits for its answer, as a first visit does (see ../tasks/area.ts)
  },
  component: StartPage,
});

/**
 * The record (09 §3.2 `/check-ins/:recordId`): its author's draft in the editor (SCR-04), which becomes SCR-05 in
 * place on submit; once shared, SCR-05, with `?v=` for an earlier version (API-020).
 */
export const recordRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$recordId',
  staticData: { title: CHECKIN },
  validateSearch: versionSearch,
  loaderDeps: ({ search }) => ({ v: search.v }),
  loader: {
    handler: async ({ context, params, deps, cause }) => {
      const recordId = idOrNotFound(params.recordId);
      const record = await arriveAtRecord(context.queryClient, context.api, recordId, cause);
      if (record.state === 'discarded') throw notFound();
      if (record.state === 'draft') {
        // a draft is its author's alone (AZ-55 a)
        if (record.view !== 'full' || record.author.id !== context.session.person.id) throw notFound();
        return { version: null };
      }
      const earlier = record.view === 'full' && deps.v !== undefined && deps.v !== record.currentSeq;
      if (earlier && !record.versions.some((version) => version.seq === deps.v)) throw notFound();
      const version =
        earlier && deps.v !== undefined ? await context.queryClient.ensureQueryData(versionQuery(context.api, recordId, deps.v)) : null;
      return { version };
    },
    staleReloadMode: 'blocking',
  },
  component: RecordPage,
});

/**
 * Amend (09 SCR-05 "Author: Amend (reason)"): the shared record's answers again, with a reason (BR-32). The author or
 * the manager a delegate wrote for (B-08).
 */
export const amendRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$recordId/amend',
  staticData: { title: AMEND.documentTitle },
  loader: {
    handler: async ({ context, params, cause }) => {
      const recordId = idOrNotFound(params.recordId);
      // the record page's read, when the person comes from it
      const record = await arriveAtRecord(context.queryClient, context.api, recordId, cause === 'enter' ? 'stay' : cause);
      const me = context.session.person.id;
      const author = record.view === 'full' && (record.author.id === me || record.onBehalfOf?.id === me);
      if (!author || record.state !== 'submitted') throw notFound();
    },
    staleReloadMode: 'blocking',
  },
  component: AmendPage,
});

/**
 * Check-ins (09 §3.2): reached from tasks, the timeline and email links, not from the navigation, so the shell
 * prefetches its chunk for everyone signed in (11 §11.4 rule 7).
 */
export const checkinsArea = {
  id: 'checkins',
  routes: [startRoute, recordRoute, amendRoute],
  prefetch: () => Promise.all([StartPage.preload(), RecordPage.preload(), AmendPage.preload()]).then(() => {}),
} as const satisfies Area;
