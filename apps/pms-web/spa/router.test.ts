// @vitest-environment happy-dom
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '@tanstack/react-router';
import { WS_INSIGHTS_ENDPOINTS } from '@pms/contracts/api';
import { PageHeader } from '@pms/ui';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { createQueryClient } from './queryClient.ts';
import { AREAS, ROUTER_OPTIONS, createAppRouter } from './router.tsx';
import type { Area } from './routing/area.ts';
import { NotFoundPage } from './routing/outcomes.tsx';
import { PAGE_TRANSITION } from './routing/pageTransition.tsx';
import { navFor } from './routing/nav.ts';
import { followRouteChanges } from './routing/routeChange.ts';
import { cachedSession } from './routing/session.ts';
import {
  announced,
  heading,
  mountAnnouncer,
  mountApp as mount,
  openApp as open,
  unmountAnnouncer,
} from './testing/app.ts';
import { type FakeWorker, HEALTHY, SESSION, apiError, fakeWorker, json, on, signedIn, signedOut } from './testing/fakeWorker.ts';

const PAGES = AREAS.flatMap((area: Area) => area.routes);
const pathOf = (route: (typeof PAGES)[number]) => (route.options as { path: string }).path;
/** Each area's first route is the page its navigation item leads to; the routes after it are the area's own pages. */
const NAV_PAGES = AREAS.map((area: Area) => area.routes[0]).filter((route) => route !== undefined);
/** Pages that take no id. A page that reads one record by id is rendered by its area's own tests, with that record. */
const STATIC_PAGES = PAGES.filter((route) => !pathOf(route).includes('$'));

/** Insights shows only to managers and admins, and answers NOT_FOUND ("Page not found") to anyone else: a manager with
 *  nobody yet in scope. */
const INSIGHTS_MANAGER = (): FakeWorker =>
  signedIn(
    { capabilities: ['workspace.manager'] },
    on(WS_INSIGHTS_ENDPOINTS['API-350'], () => ({
      people: 0,
      truncated: false,
      departments: [],
      departmentId: null,
      goals: { active: 0, onTrack: 0, atRisk: 0, offTrack: 0, stale: 0, aligned: 0, awaitingApproval: 0, alignedPercent: null, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
      targets: { count: 0, behind: 0, averageAchievement: null, averageElapsed: null },
      oneOnOnes: { held: 0, previousHeld: 0, peopleWithNone: 0, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
      feedback: { asked: 0, responded: 0, responseRate: null },
      reviews: { cycle: null, total: 0, awaitingSelf: 0, awaitingManager: 0, inCalibration: 0, published: 0, acknowledged: 0, managerDonePercent: null },
      items: [],
    })),
  );

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

const sessionCalls = (calls: string[]) => calls.filter((call) => call === 'GET /api/v1/session').length;

describe('router (08 §2.6, 09 §3.2)', () => {
  it('opens / on Home, replacing the entry so Back never lands on the redirect', async () => {
    const { router, history } = await open('/');
    expect((await heading()).textContent).toBe('Home');
    expect(router.state.location.pathname).toBe('/home');
    expect(history.length).toBe(1);
  });

  it('sends a signed-out visit to / to sign-in, which returns to Home', async () => {
    const { router } = await open('/', signedOut());
    expect(await heading('Sign in')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toEqual({ return: '/home' });
  });

  it("has a route at each navigation item's place, in the navigation's order, and keeps the check-ins", async () => {
    expect(NAV_PAGES.map(pathOf)).toEqual(['/home', '/team', '/goals', '/targets', '/one-on-ones', '/feedback', '/reviews', '/insights', '/people', '/tasks']);
    // the sidebar groups its items, so its order is not the areas'; the places are the same
    expect(navFor(['tasks.checkins', 'workspace.manager']).map((item) => item.href).sort()).toEqual(NAV_PAGES.map(pathOf).sort());
    const { router } = await open('/home');
    expect(Object.keys(router.routesByPath)).toContain('/check-ins/$recordId');
  });

  it('has no Me page: the old address /me goes to Home, replacing the entry so Back never lands on it', async () => {
    const { router, history } = await open('/me');
    expect((await heading()).textContent).toBe('Home');
    expect(router.state.location.pathname).toBe('/home');
    expect(history.length).toBe(1);
    expect(document.title).toBe('Home · PMS');
    expect(PAGES.map(pathOf)).not.toContain('/me');
    expect(navFor(['tasks.checkins', 'workspace.manager', 'workspace.admin']).map((item) => item.href)).not.toContain('/me');
    expect(screen.queryByText('My performance')).toBeNull();
  });

  it('sends /me?tab=ratings to Home too, and a link from a page to /me lands on Home with one step back', async () => {
    const { go, router, history } = await open('/tasks?status=overdue');
    await go('/me?tab=ratings');
    expect(router.state.location.href).toBe('/home');
    expect(history.length).toBe(2); // /tasks, then Home in the place of /me
  });

  it.each(STATIC_PAGES.map((route) => [pathOf(route), route.options.staticData?.title] as const))(
    'renders %s inside <main>, titled "%s · PMS"',
    async (path, title) => {
      await open(path, path === '/insights' ? INSIGHTS_MANAGER() : signedIn());
      const h1 = await heading();
      expect(h1.textContent).toBe(title);
      expect(h1.closest('main')).not.toBeNull();
      expect(document.title).toBe(`${title} · PMS`);
    },
  );

  it('gives every area page its own lazy chunk: a component that loads before it renders (D80)', () => {
    const lazy = (route: (typeof PAGES)[number]) => typeof (route.options.component as { preload?: unknown } | undefined)?.preload === 'function';
    for (const route of PAGES.filter((candidate) => candidate.options.component !== undefined && lazy(candidate))) {
      expect(route.options.component, pathOf(route)).toHaveProperty('preload', expect.any(Function));
    }
    // a route with a component that is not a lazy page is a mistake: only the redirect-only route below has none
    expect(PAGES.filter((route) => !lazy(route)).map(pathOf)).toEqual(['/feedback/respond/$id']);
  });

  it('has no page for an address that only goes to a drawer: answering feedback moved into a drawer, and its old address redirects', async () => {
    const respond = PAGES.find((route) => pathOf(route) === '/feedback/respond/$id');
    expect(respond?.options.component).toBeUndefined();
    const { router, history } = await open('/feedback/respond/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10');
    expect(router.state.location.pathname).toBe('/feedback');
    expect(router.state.location.search).toMatchObject({ tab: 'give', respond: '2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10' });
    expect(history.length).toBe(1);
  });

  it('shows the same "Page not found" for any path no area has, inside the signed-in shell (UX-16)', async () => {
    await open('/no-such-area/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10');
    const h1 = await heading();
    expect(h1.textContent).toBe('Page not found');
    expect(h1.closest('main')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(document.title).toBe('Page not found · PMS');
  });

  it('sets the timing and loading options of 11 §11.4 for every route', async () => {
    const { router } = await open('/tasks');
    expect(router.options).toMatchObject({
      defaultPendingMs: 300,
      defaultPendingMinMs: 200,
      defaultPreload: false,
      scrollRestoration: false,
      defaultViewTransition: PAGE_TRANSITION,
      defaultNotFoundComponent: NotFoundPage,
    });
  });

  it('checks paths against the route tree, so a tree whose types collapsed to any fails to compile (routing/area.ts)', () => {
    const { api, system } = signedIn();
    const router = createAppRouter({ queryClient: createQueryClient(), api, system });
    expect(router.buildLocation({ to: '/tasks' }).pathname).toBe('/tasks');
    // @ts-expect-error '/not-a-route' is no route's path; if this line compiles, every route's type has become any
    expect(router.buildLocation({ to: '/not-a-route' }).pathname).toBe('/not-a-route');
  });

  it('has no persona step-up route outside a staging build (08 §A4.1a, guard 5)', async () => {
    const { router } = await open('/tasks');
    expect(Object.keys(router.routesByPath)).toContain('/sign-in');
    expect(Object.keys(router.routesByPath)).not.toContain('/sign-in/step-up');
  });

  it("shows a loader's notFound() as \"Page not found\" in the route's place, inside its layout (UX-16)", async () => {
    const root = createRootRoute({ component: () => h('main', null, h(Outlet)) });
    const record = createRoute({
      getParentRoute: () => root,
      path: '/records/$id',
      loader: () => {
        throw notFound();
      },
      component: () => h('h1', null, 'A record'),
    });
    const history = createMemoryHistory({ initialEntries: ['/records/1'] });
    render(h(RouterProvider, { router: createRouter({ routeTree: root.addChildren([record]), history, ...ROUTER_OPTIONS }) }));
    const h1 = await heading();
    expect(h1.textContent).toBe('Page not found');
    expect(h1.closest('main')).not.toBeNull();
  });
});

describe('session bootstrap (11 §11.4 rule 1, LS-5)', () => {
  it('reads the session once per page load, not on each navigation', async () => {
    const { go, worker } = await open('/tasks');
    await go('/home');
    await go('/nowhere');
    await go('/tasks');
    expect(sessionCalls(worker.calls)).toBe(1);
  });

  it.each(['/me?tab=ratings', '/nowhere'])(
    'sends a signed-out visit to %s to sign-in, which returns there, replacing the entry (09 §4.1)',
    async (path) => {
      const { router, history } = await open(path, signedOut());
      expect((await heading('Sign in')).closest('main')).not.toBeNull();
      expect(router.state.location.pathname).toBe('/sign-in');
      expect(router.state.location.search).toEqual({ return: path });
      expect(history.length).toBe(1);
      expect(document.title).toBe('Sign in · PMS');
    },
  );

  it('opens the public pages with no session and no read: "PMS" and no navigation (09 §3.2)', async () => {
    const worker = signedOut();
    await open('/sign-in', worker);
    expect(screen.getByRole('link', { name: 'PMS' }).getAttribute('href')).toBe('/home');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(sessionCalls(worker.calls)).toBe(0);
  });

  it('shows "We can\'t reach the PMS right now" in the minimal frame when the session has no answer, and tries again', async () => {
    let up = false;
    const worker = fakeWorker({
      'GET /api/v1/session': () => (up ? json(SESSION) : Promise.reject(new TypeError('Failed to fetch'))),
      'GET /healthz': () => json(HEALTHY),
    });
    await open('/tasks', worker);
    expect((await heading()).textContent).toBe("We can't reach the PMS right now");
    expect(screen.queryByRole('navigation')).toBeNull();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await heading('My tasks')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it("shows \"We can't reach the PMS right now\", never \"Page not found\", when the Worker has no session route", async () => {
    await open('/tasks', fakeWorker()); // every path answers the API's 404
    expect((await heading()).textContent).toBe("We can't reach the PMS right now");
    expect(document.title).toBe("We can't reach the PMS right now · PMS");
  });

  it('shows the minimal frame while a slow session loads, then the shell, with one <main> throughout (CMP-64)', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    mount('/tasks', fakeWorker({ 'GET /api/v1/session': () => ready.then(() => json(SESSION)) }));
    // from the first paint: the signed-in frame's shape and the page's skeleton under its title; the mark is not a control until the session is in
    await waitFor(() => expect(document.querySelector('[data-component="app-shell"][data-variant="pending"]')).not.toBeNull());
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect((await screen.findByRole('heading', { level: 1, name: 'My tasks' })).closest('main')).not.toBeNull();
    expect(document.querySelector('main [aria-busy="true"]')).not.toBeNull();
    expect(document.title).toBe('My tasks · PMS'); // the route's title while it loads (11 §11.4 rule 3)
    await act(async () => answer());
    expect(await heading('My tasks')).toBeTruthy();
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it('draws the role\'s own shell from the first paint when the sign-in left its page-shape hint, and keeps it when the session answers', async () => {
    const hint = encodeURIComponent(JSON.stringify({ c: SESSION.capabilities, v: false }));
    const jar = vi.spyOn(document, 'cookie', 'get').mockReturnValue(`__Host-pms_ui=${hint}`);
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    try {
      mount('/tasks', fakeWorker({ 'GET /api/v1/session': () => ready.then(() => json(SESSION)) }));
      // the navigation is the role's, the person's foot is an inert stand-in, and the page's skeleton is under its title: all before the session is in
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      expect(within(nav).getAllByRole('link').length).toBe(navFor(SESSION.capabilities).length);
      expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-variant')).toBe('signed-in');
      expect(document.querySelector('[data-component="app-shell"] [inert] [data-component="avatar"]')).not.toBeNull();
      expect(document.querySelector('main [aria-busy="true"]')).not.toBeNull();
      await act(async () => answer());
      expect(await heading('My tasks')).toBeTruthy();
      // the same navigation as the hint drew (React keeps the shell itself in the app; the test's dev wrapper draws it again)
      expect(within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link').length).toBe(navFor(SESSION.capabilities).length);
      expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-variant')).toBe('signed-in');
      expect(document.querySelector('[data-component="app-shell"] [inert] [data-component="avatar"]')).toBeNull();
    } finally {
      jar.mockRestore();
    }
  });

  it('shows the paused page, with nothing to press, when the daily quota is reached (09 §3.10)', async () => {
    await open('/tasks', fakeWorker({ 'GET /api/v1/session': () => apiError('QUOTA_EXHAUSTED', 429) }));
    expect((await heading()).textContent).toBe('The PMS is paused until 05:30 IST');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it("shows the session's global mode from the first paint: read-only in the notice bar, locked as the full page (AZ-21)", async () => {
    await open('/tasks', signedIn({ mode: 'read_only' }));
    expect(document.querySelector('[data-component="notice"][data-kind="read-only"]')?.textContent).toContain('The PMS is read-only for maintenance.');
    cleanup();
    // locked, the API answers every other read MAINTENANCE: an answer of any other kind would end the maintenance page
    // (My tasks also reads Home's attention list, API-330, so both of its reads answer MAINTENANCE)
    await open('/tasks', signedIn({ mode: 'locked' }, { 'GET /api/v1/me/tasks': () => apiError('MAINTENANCE', 503), 'GET /api/v1/home': () => apiError('MAINTENANCE', 503) }));
    const h1 = await heading();
    expect(h1.textContent).toBe('The PMS is temporarily unavailable');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(document.title).toBe('The PMS is temporarily unavailable · PMS');
  });
});

describe('the signed-in shell (CMP-64, CMP-65)', () => {
  it('puts the skip link first and one <main> on the page; the mark opens the sidebar and Home is in the navigation (ui-standards 3.7e)', async () => {
    await open('/tasks');
    const focusable = document.querySelectorAll('a[href], button');
    expect(focusable[0]?.textContent).toBe('Skip to main content');
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'PMS, open sidebar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/home');
  });

  // Which items a session gets, and in what order, is routing/nav.ts's to decide and its test's to check.
  it("shows the session's navigation in nav.ts's order and marks where the person is (09 §3.1)", async () => {
    const capabilities = ['tasks.checkins'] as const;
    window.localStorage.setItem('pms.nav.collapsed', '0'); // pinned open: the links carry their words
    const { go } = await open('/tasks', signedIn({ capabilities: [...capabilities] }));
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(navFor(capabilities).map((item) => item.label));
    expect(within(nav).getByRole('link', { name: 'Tasks' }).getAttribute('aria-current')).toBe('page');
    await go('/tasks/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10'); // no such page, but in the Tasks section
    expect(within(nav).getByRole('link', { name: 'Tasks' }).getAttribute('aria-current')).toBe('true');
    expect(within(nav).getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
    window.localStorage.removeItem('pms.nav.collapsed');
  });

  it('keeps the same links in a panel from one "Menu" button on a narrow window, and following one lands like any navigation', async () => {
    // a window narrower than 1024 px: the sidebar is a panel, opened from the top bar
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: !query.includes('1024px'), media: query, addEventListener() {}, removeEventListener() {} }));
    window.matchMedia = globalThis.matchMedia;
    try {
      // the app whole, as main.tsx starts it: React Aria's links navigate through App's provider
      unmountAnnouncer(); // App mounts its own
      const { api, system } = signedIn();
      const queryClient = createQueryClient();
      const router = createAppRouter({ queryClient, api, system, history: createMemoryHistory({ initialEntries: ['/goals'] }) });
      render(h(App, { router, queryClient }));
      await heading('Goals');
      expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull(); // not in the page until the panel opens
      const menu = screen.getByRole('button', { name: 'Menu' });
      expect(menu.getAttribute('aria-expanded')).toBe('false');
      // the bar names the section only when that adds to the page's own heading ("Goals" is the heading here)
      expect(within(screen.getAllByRole('banner')[0] as HTMLElement).queryByText('Goals')).toBeNull();
      await act(async () => {
        fireEvent.click(menu);
      });
      const panel = await screen.findByRole('dialog', { name: 'Main menu' });
      const links = within(within(panel).getByRole('navigation', { name: 'Main' })).getAllByRole('link');
      expect(links.map((link) => link.textContent)).toEqual(navFor([]).map((item) => item.label));
      expect(links.find((link) => link.textContent === 'Goals')?.getAttribute('aria-current')).toBe('page');
      expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
      await act(async () => {
        fireEvent.click(links.find((link) => link.textContent === 'Targets') as HTMLElement);
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      const h1 = await heading('Targets');
      expect(router.state.location.pathname).toBe('/targets');
      await waitFor(() => expect(document.activeElement).toBe(h1));
      expect(within(screen.getAllByRole('banner')[0] as HTMLElement).queryByText('Targets')).toBeNull(); // the heading names it
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['UNAUTHENTICATED', 'unauthenticated', '/sign-in', 'Sign in'],
    ['SESSION_ENDED', 'session-ended', '/session-ended', 'Your session ended'],
  ] as const)(
    'after a %s mid-session, goes to %s and back afterwards, keeping nothing it read (UX-30)',
    async (_code, failure, path, title) => {
      const { router, history, worker, queryClient } = await open('/tasks?status=overdue');
      act(() => worker.system.report({ answered: true, ok: false, write: false, failure }));
      expect(await heading(title)).toBeTruthy();
      expect(router.state.location.pathname).toBe(path);
      expect(router.state.location.search).toEqual({ return: '/tasks?status=overdue' });
      expect(history.length).toBe(1);
      expect(worker.system.getSnapshot().session).toBeNull();
      await waitFor(() => expect(cachedSession(queryClient)).toBeUndefined());
    },
  );

  it('shows nothing of a page whose read a 401 answered, not even its error page, on the way to sign in (09 §9.5)', async () => {
    const id = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
    let ended = false; // the session's read answers, and the session ends before the record's
    const worker = signedIn(
      {},
      {
        'GET /api/v1/session': () => (ended ? apiError('UNAUTHENTICATED', 401) : json(SESSION)),
        [`GET /api/v1/records/${id}`]: () => {
          ended = true;
          return apiError('UNAUTHENTICATED', 401);
        },
      },
    );
    const titles = new Set<string>();
    const observer = new MutationObserver(() => {
      for (const h1 of document.querySelectorAll('h1')) titles.add(h1.textContent ?? '');
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const { router } = mount(`/check-ins/${id}`, worker);
    expect(await heading('Sign in')).toBeTruthy();
    observer.disconnect();
    // the record's skeleton names its page while it loads (the first paint of a visit); no error page, and no other heading, ever shows
    expect([...titles].sort()).toEqual(['Check-in', 'Sign in']);
    expect(router.state.location.search).toEqual({ return: `/check-ins/${id}` });
  });

  it('replaces an open page with maintenance like a route change, and brings it back with its name (11 §11.7 rule 5)', async () => {
    const { worker } = await open('/nowhere');
    act(() => worker.system.report({ answered: true, ok: false, write: true, failure: 'maintenance' }));
    const h1 = await heading('The PMS is temporarily unavailable');
    expect(document.activeElement).toBe(h1);
    expect(document.title).toBe('The PMS is temporarily unavailable · PMS');
    await waitFor(() => expect(announced()).toEqual(['The PMS is temporarily unavailable']));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await heading('Page not found')).toBeTruthy();
    expect(document.title).toBe('Page not found · PMS');
  });

  it('names maintenance, not the route beneath it, when the person navigates while it is up', async () => {
    const { worker, go } = await open('/tasks');
    act(() => worker.system.report({ answered: true, ok: false, write: true, failure: 'maintenance' }));
    await heading('The PMS is temporarily unavailable');
    const h1 = await go('/nowhere');
    expect(h1.textContent).toBe('The PMS is temporarily unavailable');
    expect(document.activeElement).toBe(h1);
    expect(document.title).toBe('The PMS is temporarily unavailable · PMS');
    await waitFor(() => expect(announced()).toContain('The PMS is temporarily unavailable'));
    expect(announced()).not.toContain('Page not found');
  });

  it('shows a call with no answer in the notice bar, whose Try again asks the health check (09 §3.10)', async () => {
    const { worker } = await open('/tasks');
    act(() => worker.system.report({ answered: false, ok: false, write: false, failure: 'unreachable' }));
    const bar = document.querySelector('[data-component="notice"][data-kind="network"]');
    expect(bar?.textContent).toContain("We can't reach the PMS right now.");
    fireEvent.click(within(bar as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(document.querySelector('[data-component="notice"]')).toBeNull());
    expect(worker.calls).toContain('GET /healthz');
  });

  it('has no staging banner outside a staging build (08 §A4.1a, guard 5)', async () => {
    await open('/tasks');
    expect(document.querySelector('[data-staging-only]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/synthetic data/i);
  });
});

describe('route changes (11 §15.2)', () => {
  it('moves nothing on the first page of a visit, so the skip link stays the first stop', async () => {
    for (const [path, worker] of [
      ['/tasks', signedIn()],
      ['/', signedIn()],
      ['/nowhere', signedIn()],
      ['/sign-in', signedOut()],
    ] as const) {
      await open(path, worker);
      expect(document.activeElement).toBe(document.body);
      expect(announced()).toEqual([]);
      cleanup();
    }
  });

  it('after an SPA navigation, focuses the new h1 and announces the page by name', async () => {
    const { go } = await open('/tasks');
    const h1 = await go('/home');
    expect(h1.textContent).toBe('Home');
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(announced()).toEqual(['Home']);
    expect(document.title).toBe('Home · PMS');
  });

  it('does the same for a page that is not found', async () => {
    const { go } = await open('/tasks');
    const h1 = await go('/nowhere');
    expect(h1.textContent).toBe('Page not found');
    expect(document.activeElement).toBe(h1);
    expect(announced()).toEqual(['Page not found']);
  });

  it("leaves the title to a page's PageHeader once it renders, a change of search included (CMP-28)", async () => {
    const root = createRootRoute({ component: () => h('main', null, h(Outlet)) });
    const outcome = createRoute({
      getParentRoute: () => root,
      path: '/outcome',
      staticData: { title: 'An outcome' },
      component: () => h('h1', null, 'An outcome'),
    });
    const record = createRoute({
      getParentRoute: () => root,
      path: '/records/$id',
      staticData: { title: 'Check-in' }, // what the page's skeleton would show
      component: () => h(PageHeader, { title: 'Check-in with a sample person · March' }),
    });
    const history = createMemoryHistory({ initialEntries: ['/outcome'] });
    const router = createRouter({ routeTree: root.addChildren([outcome, record]), history, ...ROUTER_OPTIONS });
    followRouteChanges(router);
    render(h(RouterProvider, { router }));
    await heading('An outcome');
    expect(document.title).toBe('An outcome · PMS');
    await act(() => router.navigate({ href: '/records/1' }));
    await heading('Check-in with a sample person · March');
    expect(document.title).toBe('Check-in with a sample person · March · PMS');
    await act(() => router.navigate({ href: '/records/1?tab=history' }));
    expect(document.title).toBe('Check-in with a sample person · March · PMS');
    await act(() => router.navigate({ href: '/outcome' }));
    expect(document.title).toBe('An outcome · PMS');
  });

  it('moves nothing when only the query string or the hash changes, where filters live (09 §3.2)', async () => {
    const { router, go } = await open('/tasks');
    await go('/tasks?status=overdue');
    await go('/tasks?status=overdue#due');
    expect(router.state.location.href).toBe('/tasks?status=overdue#due');
    expect(document.activeElement).toBe(document.body);
    expect(announced()).toEqual([]);
  });

  it('writes nothing to browser storage while navigating or leaving the page (AZ-51)', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { go } = await open('/');
    await go('/home');
    await go('/nowhere');
    window.dispatchEvent(new Event('pagehide'));
    expect(setItem).not.toHaveBeenCalled();
    expect([sessionStorage.length, localStorage.length]).toEqual([0, 0]);
  });
});
