import type { RecordFull } from '@pms/contracts/api';
import { createRoute, notFound, redirect } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { AMEND, CHECKIN } from './copy.ts';
import { arriveAtRecord, showNext, startCheckin, versionQuery } from './queries.ts';
import { closedBy, idOrNotFound, startSearch, versionSearch } from './route.ts';
import { CheckinPending } from './skeleton.tsx';

// One chunk for each of the two screens. Writing and amending are drawers over a page (./drawer), a chunk of their own that the
// page loads when its address asks for one; the routes for them only send the old addresses there.
const StartPage = lazyPage(() => import('./start/StartPage.tsx'), 'StartPage');
const RecordPage = lazyPage(() => import('./record/RecordPage.tsx'), 'RecordPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.

/**
 * SCR-04's entry from a task (09 §3.2 `/check-ins/:assignmentId/edit`), kept for bookmarks and the old links: API-012 starts the
 * assignment, and the draft opens as a drawer over My tasks (`/tasks?write=<record id>`; over Home with `?over=home`), where a reload or a
 * later visit finds it (a started assignment can't start again). The page shows only when the editor won't open.
 */
export const startRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$assignmentId/edit',
  staticData: { title: CHECKIN },
  validateSearch: startSearch,
  loaderDeps: ({ search }) => ({ over: search.over }),
  // no skeleton of its own: this route shows a page only when the editor won't open, and mostly redirects
  loader: {
    handler: async ({ context, params, deps }) => {
      const assignmentId = idOrNotFound(params.assignmentId);
      // starting is a write: an admin viewing as the person can't, so the page says so instead of a refusal
      if (context.session.viewingAs) return { closed: 'viewOnly' as const };
      let record: RecordFull;
      try {
        record = await startCheckin(context.api, assignmentId);
      } catch (error) {
        const closed = closedBy(error);
        if (closed) return { closed };
        throw error;
      }
      // the start's answer is the draft the drawer shows: it reads nothing more when it opens
      showNext(context.queryClient, record);
      throw redirect(deps.over === 'home' ? { to: '/home', search: { write: record.id }, replace: true } : { to: '/tasks', search: { write: record.id }, replace: true });
    },
    staleReloadMode: 'blocking', // a return waits for its answer, as a first visit does (see ../tasks/area.ts)
  },
  component: StartPage,
});

/**
 * The record (09 §3.2 `/check-ins/:recordId`): once shared, SCR-05, with `?v=` for an earlier version (API-020) and `?amend=` for the
 * amend drawer over it. Its author's draft is written in a drawer over My tasks, so a draft's address goes there.
 */
export const recordRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$recordId',
  staticData: { title: CHECKIN },
  validateSearch: versionSearch,
  pendingComponent: CheckinPending,
  loaderDeps: ({ search }) => ({ v: search.v }),
  loader: {
    handler: async ({ context, params, deps, cause }) => {
      const recordId = idOrNotFound(params.recordId);
      const record = await arriveAtRecord(context.queryClient, context.api, recordId, cause);
      if (record.state === 'discarded') throw notFound();
      if (record.state === 'draft') {
        // a draft is its author's alone (AZ-55 a)
        if (record.view !== 'full' || record.author.id !== context.session.person.id) throw notFound();
        // an admin viewing as the author sees the draft's metadata here: a draft is private writing, and a view writes nothing
        if (context.session.viewingAs) return { version: null };
        // the draft is written in the drawer over My tasks; the read just made is the one it opens with
        showNext(context.queryClient, record);
        throw redirect({ to: '/tasks', search: { write: record.id }, replace: true });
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
 * Amend (09 SCR-05 "Author: Amend (reason)"), kept for bookmarks: the shared record's answers again, with a reason (BR-32), are a
 * drawer over the record (`/check-ins/:recordId?amend=<record id>`). The author or the manager a delegate wrote for (B-08).
 */
export const amendRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/check-ins/$recordId/amend',
  staticData: { title: AMEND.documentTitle },
  pendingComponent: CheckinPending,
  loader: {
    handler: async ({ context, params, cause }) => {
      const recordId = idOrNotFound(params.recordId);
      // the record page's read, when the person comes from it
      const record = await arriveAtRecord(context.queryClient, context.api, recordId, cause === 'enter' ? 'stay' : cause);
      const me = context.session.person.id;
      const author = record.view === 'full' && (record.author.id === me || record.onBehalfOf?.id === me);
      if (!author || record.state !== 'submitted') throw notFound();
      showNext(context.queryClient, record); // the record page does not read it again
      throw redirect({ to: '/check-ins/$recordId', params: { recordId }, search: { amend: recordId }, replace: true });
    },
    staleReloadMode: 'blocking',
  },
});

/**
 * Check-ins (09 §3.2): reached from tasks, the timeline and email links, not from the navigation, so the shell
 * prefetches its chunk for everyone signed in (11 §11.4 rule 7).
 */
export const checkinsArea = {
  id: 'checkins',
  routes: [startRoute, recordRoute, amendRoute],
  prefetch: () => Promise.all([StartPage.preload(), RecordPage.preload()]).then(() => {}),
} as const satisfies Area;
