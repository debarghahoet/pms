// @vitest-environment happy-dom
// The tours' host with the fake Worker: offered once and never unasked, remembered per tour and version in the
// person's preferences, restartable at any time, quiet while an admin views as someone and on the sign-in pages. The
// pages are small stand-ins under the real signed-in shell, so the navigation the tours point at is the real RoleNav,
// and the host is the one the shell mounts.
import { type Capability, type Session, WS_PREFS_ENDPOINTS } from '@pms/contracts/api';
import { findTourTarget } from '@pms/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, Fragment, createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../queryClient.ts';
import { rootRoute, signedInLayout } from '../../routing/shell.tsx';
import { mountAnnouncer, unmountAnnouncer } from '../../testing/app.ts';
import { SESSION, apiError, on, signedIn } from '../../testing/fakeWorker.ts';
import { TOUR } from './copy.ts';
import { nextToOffer } from './offer.ts';
import { isViewingAs } from '../viewAs/session.ts';
import { startTour, useTour } from './store.ts';
import { TOURS, offeredFor, toursFor } from './tours.ts';

// the landmarks each stand-in page marks, as the areas do
const PAGES = {
  '/home': ['home.list'],
  '/goals': ['goals.primary', 'goals.views', 'goals.list'],
  '/targets': ['targets.primary'],
  '/one-on-ones': ['one-on-ones.primary'],
  '/feedback': ['feedback.primary'],
  '/reviews': ['reviews.primary', 'reviews.views'],
  '/insights': ['insights.list'],
  '/people': ['people.primary', 'people.views', 'people.list'],
} as const;

const EVERYONE: readonly Capability[] = [];

/** A viewing that started now and has its 30 minutes ahead, so the shell's bar does not run out and leave the page. */
const viewingAsNow = () => ({ displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() });
const MANAGER: readonly Capability[] = ['workspace.manager'];
const ADMIN: readonly Capability[] = ['workspace.admin'];

let stored: Record<string, unknown> = {};

/**
 * A window under 1024 px: the shell asks `matchMedia` at its first render, and then puts no sidebar in the page (it
 * opens as a panel from the top bar's "Menu" button).
 */
function narrowWindow(): void {
  const query = (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} });
  vi.spyOn(window, 'matchMedia').mockImplementation(query as never);
}

beforeEach(() => {
  stored = {};
  mountAnnouncer();
  // happy-dom lays nothing out: everything in the page has a box (the shell renders only what the width shows)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 100, top: 100, width: 80, height: 80, right: 180, bottom: 180, x: 100, y: 100, toJSON: () => ({}) }) as DOMRect,
  );
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  unmountAnnouncer();
  vi.restoreAllMocks();
});

function Menu(): ReactNode {
  const { tours, start } = useTour();
  return h('ul', { 'aria-label': 'Tour entries' }, ...tours.map((tour) => h('li', { key: tour.id }, h('button', { onClick: () => start(tour.id) }, tour.label))));
}

interface Open {
  capabilities?: readonly Capability[];
  /** An admin views as this person: the session says so (`viewingAs`), as API-005 would. */
  suppressed?: boolean;
  path?: string;
  /** Answers API-345; the default reads `stored`. */
  prefs?: () => Response | { prefs: Record<string, unknown> };
  session?: object;
}

async function open(options: Open = {}) {
  const session = { ...SESSION, capabilities: [...(options.capabilities ?? EVERYONE)], ...options.session } as Session;
  const viewing = options.suppressed ? { viewingAs: viewingAsNow() } : {};
  const worker = signedIn(
    { capabilities: session.capabilities, ...options.session, ...viewing },
    {
      ...on(WS_PREFS_ENDPOINTS['API-345'], () => (options.prefs ? options.prefs() : { prefs: stored }) as never),
      ...on(WS_PREFS_ENDPOINTS['API-346'], ({ body }) => {
        stored[body.key] = body.value;
        return body;
      }),
    },
  );
  const pages = Object.entries(PAGES).map(([path, marks]) =>
    createRoute({
      getParentRoute: () => signedInLayout,
      path,
      component: () => h('div', null, h('h1', null, path.slice(1)), ...marks.map((m) => h('div', { key: m, 'data-tour': m }, m))),
    }),
  );
  const signIn = createRoute({ getParentRoute: () => rootRoute, path: '/sign-in', component: () => h('h1', null, 'Sign in') });
  const routeTree = rootRoute.addChildren([signedInLayout.addChildren(pages), signIn]);
  const queryClient = createQueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient, api: worker.api, system: worker.system },
    history: createMemoryHistory({ initialEntries: [options.path ?? '/home'] }),
    defaultPendingMs: 50,
    defaultPendingMinMs: 0,
    InnerWrap: ({ children }: { children: ReactNode }) =>
      h(Fragment, null, children, h(Menu)),
  });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router: router as never }) }));
  await screen.findByRole('heading', { level: 1 });
  const writes = () => worker.requests.filter((r) => r.init.method === 'POST' && r.url === '/api/v1/org/prefs').map((r) => r.body);
  const reads = () => worker.calls.filter((call) => call === 'GET /api/v1/org/prefs').length;
  return { worker, router, writes, reads, path: () => router.state.location.pathname };
}

const card = () => screen.findByRole('dialog', { name: 'Guided tour' });
const offerDialog = (name: string) => screen.findByRole('dialog', { name });
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));
/** The stand-in menu of tours (the sidebar has a "Take the tour" button of its own). */
const entries = () => within(screen.getByRole('list', { name: 'Tour entries' }));
const entry = (name: string) => entries().getByRole('button', { name });
const pressEntry = (name: string) => act(() => fireEvent.click(entry(name)));
/** What the card says: its text without the other steps' words, which it keeps hidden so its size never changes. */
const stepText = () => {
  const copy = screen.getByRole('dialog', { name: 'Guided tour' }).cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent ?? '';
};
/** The step has shown: its words are on the card and the spotlight is open on it (between steps Next does nothing). */
const onStep = (words: string) =>
  waitFor(() => {
    expect(stepText()).toContain(words);
    expect(document.querySelector('[data-component="tour"]')?.getAttribute('data-state')).toBe('shown');
  });
const noTour = () => expect(screen.queryByRole('dialog')).toBeNull();

describe('offering a tour', () => {
  it('offers the first tour in a small dialog on a first sign-in, and starts nothing unasked', async () => {
    const run = await open();
    const dialog = await offerDialog(TOUR.offer.everyone.title);
    expect(within(dialog).getByRole('button', { name: 'Start the tour' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Not now' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();
    expect(run.reads()).toBe(1);
    expect(run.writes()).toEqual([]); // offering records nothing
  });

  it('starts the tour on "Start the tour", with focus on the tour\'s card, not left on a dialog that has closed', async () => {
    await open();
    await offerDialog(TOUR.offer.everyone.title);
    press('Start the tour');
    const tour = await card();
    expect(stepText()).toContain('Step 1 of 7');
    expect(stepText()).toContain(TOUR.everyone.home.title);
    await waitFor(() => expect(document.activeElement).toBe(tour));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TOUR.offer.everyone.title })).toBeNull());
  });

  it('remembers "Not now" as dismissed, with the tour\'s version, and does not offer again on the next visit', async () => {
    const first = await open({ capabilities: MANAGER });
    await offerDialog(TOUR.offer.everyone.title);
    press('Not now');
    await waitFor(() => expect(first.writes()).toEqual([{ key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } }]));
    noTour();
    cleanup();
    const second = await open({ capabilities: MANAGER });
    await waitFor(() => expect(second.reads()).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour(); // not this one, and not the managers' tour either: someone who turned the first down is not pressed with the rest
    expect(second.writes()).toEqual([]);
  });

  it('treats Escape on the offer as "Not now"', async () => {
    const run = await open();
    await offerDialog(TOUR.offer.everyone.title);
    act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } }]));
    await waitFor(noTour);
  });

  it('does not offer a tour already finished, and a stored value it cannot read counts as none', async () => {
    stored = { 'tour.everyone': { version: 1, outcome: 'finished' } };
    const done = await open();
    await waitFor(() => expect(done.reads()).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    cleanup();
    stored = { 'tour.everyone': { version: 'x' } };
    await open();
    await offerDialog(TOUR.offer.everyone.title);
  });

  it('says nothing, and offers nothing, when the preferences cannot be read', async () => {
    const run = await open({ prefs: () => apiError('INTERNAL', 500) as never });
    await waitFor(() => expect(run.reads()).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    expect(screen.queryAllByRole('alert').map((a) => a.textContent)).toEqual(['']); // the notice bar's empty region, saying nothing
  });

  it('offers a tour again only when its version has moved on', () => {
    const next = { ...TOURS.everyone, version: 2 };
    expect(nextToOffer([next], { everyone: { version: 1, outcome: 'finished' } })?.id).toBe('everyone');
    expect(nextToOffer([TOURS.everyone], { everyone: { version: 1, outcome: 'finished' } })).toBeNull();
    expect(nextToOffer([TOURS.everyone, TOURS.manager], { everyone: { version: 1, outcome: 'dismissed' } })).toBeNull();
  });

  it('offers an employee one tour, a manager two one after the other, and an admin ONE combined tour, never several', () => {
    expect(offeredFor(EVERYONE).map((t) => t.id)).toEqual(['everyone']);
    const managers = offeredFor(MANAGER);
    expect(managers.map((t) => t.id)).toEqual(['everyone', 'manager']);
    expect(nextToOffer(managers, {})?.id).toBe('everyone');
    expect(nextToOffer(managers, { everyone: { version: 1, outcome: 'finished' } })?.id).toBe('manager');
    // an admin, with or without reports: the one tour, and nothing after it
    for (const caps of [ADMIN, [...MANAGER, ...ADMIN]]) {
      const admins = offeredFor(caps);
      expect(admins.map((t) => t.id)).toEqual(['admin']);
      expect(nextToOffer(admins, {})?.id).toBe('admin');
      expect(nextToOffer(admins, { admin: { version: TOURS.admin.version, outcome: 'finished' } })).toBeNull();
    }
  });

  it('earns the manager and admin tours by capability alone; the menu lists them all, the admin\'s combined one first', () => {
    expect(toursFor(EVERYONE).map((t) => t.id)).toEqual(['everyone']);
    expect(toursFor(MANAGER).map((t) => t.id)).toEqual(['everyone', 'manager']);
    expect(toursFor(ADMIN).map((t) => t.id)).toEqual(['admin', 'everyone']); // the employee tour on request, never offered unasked
    expect(toursFor([...MANAGER, ...ADMIN]).map((t) => t.id)).toEqual(['admin', 'everyone', 'manager']);
  });

  it('offers the admins\' combined tour again once, to an admin who saw the old, separate admin tour (the version moved on)', () => {
    expect(TOURS.admin.version).toBe(2);
    expect(nextToOffer([TOURS.admin], { admin: { version: 1, outcome: 'finished' } })?.id).toBe('admin');
  });
});

describe('running the tour', () => {
  it('goes through the seven steps across the areas, to Done, and records it finished', async () => {
    const run = await open();
    await offerDialog(TOUR.offer.everyone.title);
    press('Start the tour');
    await card();
    const seen: string[] = [];
    for (let step = 1; step <= 7; step += 1) {
      await onStep(`Step ${step} of 7`);
      seen.push(`${run.path()}:${screen.getByRole('heading', { level: 2 }).textContent}`);
      // a step that changes page leaves focus inside the card
      expect(screen.getByRole('dialog', { name: 'Guided tour' }).contains(document.activeElement)).toBe(true);
      press(step === 7 ? 'Done' : 'Next');
    }
    expect(seen).toEqual([
      '/home:Your home page',
      '/goals:Goals',
      '/targets:Targets',
      '/one-on-ones:1:1s',
      '/feedback:Feedback',
      '/reviews:Reviews',
      '/reviews:Find this tour again',
    ]);
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.everyone', value: { version: 1, outcome: 'finished' } }]));
    await waitFor(noTour);
  });

  it('can be left at any step, and Back goes back across a page', async () => {
    const run = await open();
    await offerDialog(TOUR.offer.everyone.title);
    press('Start the tour');
    await card();
    press('Next');
    await onStep('Step 2 of 7');
    expect(run.path()).toBe('/goals');
    press('Back');
    await onStep('Step 1 of 7');
    expect(run.path()).toBe('/home');
    press('Skip tour');
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } }]));
    await waitFor(noTour);
  });

  it('ends on Escape as dismissed', async () => {
    const run = await open();
    await offerDialog(TOUR.offer.everyone.title);
    press('Start the tour');
    await card();
    act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.everyone', value: { version: 1, outcome: 'dismissed' } }]));
  });

  it('points at the navigation\'s "Menu" button on a narrow screen, so no step is lost', async () => {
    narrowWindow();
    await open({ path: '/goals', prefs: () => ({ prefs: { 'tour.everyone': { version: 1, outcome: 'finished' } } }) });
    await waitFor(() => expect(entry('Take the tour')).toBeTruthy());
    act(() => startTour());
    await card();
    // the sidebar's links are not in the page: a step for another area points at the Menu button that opens them
    expect(document.querySelector('nav[aria-label="Main"]')).toBeNull();
    expect(findTourTarget(TOURS.everyone.steps[2]?.target ?? [])).toBe(screen.getByRole('button', { name: 'Menu' }));
    // every step of every tour finds an element on a narrow screen as well
    for (const tour of Object.values(TOURS)) {
      for (const step of tour.steps) expect(findTourTarget(step.target), `${tour.id}/${step.id}`).not.toBeNull();
    }
  });

  it('is offered the next tour the person has not seen when one finishes (a manager\'s second)', async () => {
    const run = await open({ capabilities: MANAGER });
    await offerDialog(TOUR.offer.everyone.title);
    press('Start the tour');
    await card();
    for (let step = 1; step <= 7; step += 1) {
      await onStep(`Step ${step} of 7`);
      press(step === 7 ? 'Done' : 'Next');
    }
    await offerDialog(TOUR.offer.manager.title);
    press('Not now');
    await waitFor(() => expect(run.writes().at(-1)).toEqual({ key: 'tour.manager', value: { version: 1, outcome: 'dismissed' } }));
    noTour(); // nothing else: the person turned one down
  });

  it('gives an admin one offer and one tour of seven steps across the areas, and no second offer after it, even with reports', async () => {
    const run = await open({ capabilities: [...MANAGER, ...ADMIN] });
    await offerDialog(TOUR.offer.admin.title);
    press('Start the tour');
    await card();
    const seen: string[] = [];
    for (let step = 1; step <= 7; step += 1) {
      await onStep(`Step ${step} of 7`);
      seen.push(`${run.path()}:${screen.getByRole('heading', { level: 2 }).textContent}`);
      press(step === 7 ? 'Done' : 'Next');
    }
    expect(seen).toEqual([
      '/home:Your home page',
      '/people:Add people',
      '/people:Departments',
      '/reviews:Start a review cycle',
      '/reviews:Calibration',
      '/people:View as someone',
      '/people:Find this tour again',
    ]);
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.admin', value: { version: 2, outcome: 'finished' } }]));
    await waitFor(noTour); // not the managers' tour, and not the employee's: that was the one offer
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    expect(run.writes()).toHaveLength(1);
  });

  it('offers each role a tour on a first sign-in: employee, manager and admin', async () => {
    for (const [caps, title] of [[EVERYONE, TOUR.offer.everyone.title], [MANAGER, TOUR.offer.everyone.title], [ADMIN, TOUR.offer.admin.title]] as const) {
      await open({ capabilities: caps });
      expect(await offerDialog(title)).toBeTruthy();
      cleanup();
    }
  });

  it('runs the managers\' tour, and the admins\' combined tour, through their own pages', async () => {
    const run = await open({ capabilities: [...MANAGER, ...ADMIN], prefs: () => ({ prefs: { 'tour.admin': { version: 2, outcome: 'dismissed' } } }) });
    await waitFor(() => expect(screen.getByRole('button', { name: TOUR.menu.manager })).toBeTruthy());
    press(TOUR.menu.manager);
    await card();
    const managers: string[] = [];
    for (let step = 1; step <= 5; step += 1) {
      await onStep(`Step ${step} of 5`);
      managers.push(run.path());
      press(step === 5 ? 'Done' : 'Next');
    }
    expect(managers).toEqual(['/goals', '/goals', '/targets', '/reviews', '/insights']);
    await waitFor(() => expect(run.writes().at(-1)).toEqual({ key: 'tour.manager', value: { version: 1, outcome: 'finished' } }));
    await waitFor(noTour); // the admins' tour is not offered on top of it: it is in the menu
    pressEntry(TOUR.menu.admin);
    await card();
    const admins: string[] = [];
    for (let step = 1; step <= 7; step += 1) {
      await onStep(`Step ${step} of 7`);
      admins.push(run.path());
      press(step === 7 ? 'Done' : 'Next');
    }
    expect(admins).toEqual(['/home', '/people', '/people', '/reviews', '/reviews', '/people', '/people']);
  });

  it('points every step of every tour at something on the page it belongs to, on a wide screen', async () => {
    const run = await open({ capabilities: [...MANAGER, ...ADMIN] });
    await offerDialog(TOUR.offer.everyone.title);
    for (const tour of Object.values(TOURS)) {
      for (const step of tour.steps) {
        if (step.route !== undefined) await act(() => run.router.navigate({ href: step.route as string }));
        await waitFor(() => expect(findTourTarget(step.target, false), `${tour.id}/${step.id}`).not.toBeNull());
        // the person menu, marked by the shell wherever it is (the sidebar's foot here)
        if (step.id === 'again') expect(findTourTarget(step.target)?.getAttribute('aria-haspopup')).toBe('true');
      }
    }
    // a link in the navigation is found by its href, in the real RoleNav
    for (const href of ['/goals', '/targets', '/one-on-ones', '/feedback', '/reviews']) {
      expect(document.querySelector(`nav[aria-label="Main"] a[href="${href}"]`), href).not.toBeNull();
    }
    // People is a link under the sidebar's Admin item: in the icon rail the item stands for it
    expect(document.querySelector('nav[aria-label="Main"] a[href="/people"]')).toBeNull();
    expect(document.querySelector('nav[aria-label="Main"] [data-tour="shell.admin"]')).not.toBeNull();
  });

  it('keeps the sidebar\'s Admin item as the admin steps\' fallback, and finds People itself once the sidebar is pinned open on an admin page', async () => {
    // every step of the admin tour that points at a sidebar link also names the Admin item
    for (const step of TOURS.admin.steps) {
      const targets = [step.target].flat();
      if (targets.some((target) => target.includes('a[href="/people"]') || target.includes('a[href="/reviews"]'))) expect(targets, step.id).toContain('[data-tour="shell.admin"]');
    }
    window.localStorage.setItem('pms.nav.collapsed', '0');
    const run = await open({ capabilities: [...MANAGER, ...ADMIN] });
    await offerDialog(TOUR.offer.everyone.title);
    await act(() => run.router.navigate({ href: '/people?view=departments' }));
    await waitFor(() => expect(document.querySelector('nav[aria-label="Main"] a[href="/people"]')).not.toBeNull());
    window.localStorage.clear();
  });
});

describe('an admin\'s menu', () => {
  it('lists the combined tour as "Take the tour" and the employee tour under its own words', async () => {
    await open({ capabilities: ADMIN, prefs: () => ({ prefs: { 'tour.admin': { version: 2, outcome: 'finished' } } }) });
    await waitFor(() => expect(screen.getByRole('list', { name: 'Tour entries' })).toBeTruthy());
    expect(within(screen.getByRole('list', { name: 'Tour entries' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Take the tour', 'Tour of the basics']);
  });
});

describe('starting it again', () => {
  const finished = () => ({ prefs: { 'tour.everyone': { version: 1, outcome: 'finished' }, 'tour.manager': { version: 1, outcome: 'finished' } } });

  it('lists the tours the person may take, and starts the one chosen, at any time and from where they stand', async () => {
    const run = await open({ capabilities: MANAGER, path: '/people', prefs: finished });
    await waitFor(() => expect(screen.getByRole('list', { name: 'Tour entries' })).toBeTruthy());
    expect(within(screen.getByRole('list', { name: 'Tour entries' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Take the tour', 'Tour for managers']);
    press('Tour for managers');
    await card();
    expect(stepText()).toContain('Step 1 of 5');
    await waitFor(() => expect(run.path()).toBe('/goals'));
    press('Skip tour');
    await waitFor(() => expect(run.writes()).toEqual([{ key: 'tour.manager', value: { version: 1, outcome: 'dismissed' } }]));
    // and the first again
    pressEntry('Take the tour');
    await card();
    expect(stepText()).toContain('Step 1 of 7');
  });

  it('through the exported startTour, which gives focus back to where it was when the tour ends', async () => {
    await open({ prefs: finished });
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    document.body.append(opener);
    await waitFor(() => expect(entry('Take the tour')).toBeTruthy());
    opener.focus();
    act(() => startTour());
    const tour = await card();
    await waitFor(() => expect(document.activeElement).toBe(tour));
    press('Skip tour');
    await waitFor(() => expect(document.activeElement).toBe(opener));
    opener.remove();
  });

  it('ignores a tour the person does not have, and does nothing when no host is mounted', async () => {
    await open({ prefs: finished });
    await waitFor(() => expect(entry('Take the tour')).toBeTruthy());
    act(() => startTour('admin'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    noTour();
    cleanup();
    act(() => startTour());
    noTour();
  });
});

describe('staying quiet', () => {
  it('offers nothing, starts nothing and reads nothing while an admin views as someone', async () => {
    const run = await open({ suppressed: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    expect(run.reads()).toBe(0);
    expect(screen.queryByRole('list', { name: 'Tour entries' })?.children.length ?? 0).toBe(0);
    act(() => startTour());
    noTour();
  });

  it('follows the session\'s own word that it is a view-as session', async () => {
    expect(isViewingAs({})).toBe(false);
    expect(isViewingAs({ viewingAs: null })).toBe(false);
    const viewingAs = viewingAsNow();
    expect(isViewingAs({ viewingAs })).toBe(true);
    const run = await open({ session: { viewingAs } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    expect(run.reads()).toBe(0);
  });

  it('closes a tour that is running when a view-as session begins, and records nothing', async () => {
    const run = await open({ prefs: () => ({ prefs: { 'tour.everyone': { version: 1, outcome: 'finished' } } }) });
    await waitFor(() => expect(entry('Take the tour')).toBeTruthy());
    act(() => startTour());
    await card();
    await act(() => run.router.navigate({ href: '/sign-in' }));
    await waitFor(noTour);
    expect(run.writes()).toEqual([]);
  });

  it('never offers on a sign-in page', async () => {
    const run = await open({ path: '/sign-in' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    noTour();
    expect(run.reads()).toBe(0);
  });
});

describe('the words', () => {
  it('are plain: no product or company names, and each tour has five to seven steps', () => {
    for (const tour of Object.values(TOURS)) {
      expect(tour.steps.length, tour.id).toBeGreaterThanOrEqual(5);
      expect(tour.steps.length, tour.id).toBeLessThanOrEqual(7);
      expect(new Set(tour.steps.map((s) => s.id)).size).toBe(tour.steps.length);
    }
    const all = JSON.stringify(TOUR);
    expect(all).not.toMatch(/https?:|@|google|slack|jira|workday|lattice|15five|culture amp/i);
  });
});
