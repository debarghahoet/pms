// @vitest-environment happy-dom
// Home, the workspace's exemplar page (docs/dev/workspace-ui.md), on API-340 through the fake Worker: its data, its
// empty state with one action, its failed read, the list it kept, and its skeleton. Synthetic people, named by role.
import { WS_ORG_ENDPOINTS, type WsOrgMe } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { ORG_ME, type FakeWorker, apiError, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { HOME_PAGE } from './copy.ts';

// The chunks these tests visit, imported before them: on a busy machine a first import can outlast a findBy's second.
beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('../people/pages.tsx'), import('../me/pages.tsx')]);
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
});

const TECH = { id: '0f1e2d3c-4b5a-4968-8776-655443322110', name: 'Tech' };
const MANAGER = wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager', department: TECH });
const IN_A_TEAM: WsOrgMe = {
  me: { ...ORG_ME.me, designation: 'Team lead', department: TECH },
  manager: MANAGER,
  directReports: [wsPerson(2, 'Engineer B', { designation: 'Engineer', department: TECH }), wsPerson(3, 'Engineer C')],
  isAdmin: false,
  isManager: true,
};

const orgMe = (answer: () => WsOrgMe | Response) => on(WS_ORG_ENDPOINTS['API-340'], answer);
const reads = (worker: FakeWorker) => worker.calls.filter((call) => call === 'GET /api/v1/org/me').length;
const section = (name: string) => screen.getByRole('region', { name });
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));

/** `openApp` at /home, once API-340 has answered: on a slow machine the first `<h1>` is the skeleton's. */
async function openHome(worker: FakeWorker) {
  const app = await openApp('/home', worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('Home: the data', () => {
  it('shows the person, then their manager and their reports as one list, each named for who they are', async () => {
    const worker = signedIn({}, orgMe(() => IN_A_TEAM));
    await openHome(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(HOME_PAGE.title);
    expect(document.title).toBe('Home · PMS');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual(['You', 'Your team']);

    const you = section('You');
    expect(within(you).getByText('Sample Person')).toBeTruthy();
    expect(within(you).getByText('Team lead · Tech')).toBeTruthy();
    expect(within(you).getByText(HOME_PAGE.you.manager)).toBeTruthy();
    expect(within(you).queryByText(HOME_PAGE.you.admin)).toBeNull();

    const people = within(within(section('Your team')).getByRole('list')).getAllByRole('listitem');
    expect(people.map((item) => item.textContent)).toEqual([
      'TAYour managerTech Manager AEngineering manager · Tech',
      'EBReports to youEngineer BEngineer · Tech',
      'ECReports to youEngineer CNo designation yet',
    ]);
    expect(screen.queryByRole('button', { name: HOME_PAGE.team.manage })).toBeNull(); // not an admin
    expect(reads(worker)).toBe(1);
  });

  it('offers an admin the people admin from the team section', async () => {
    const { router } = await openHome(signedIn({}, orgMe(() => ({ ...IN_A_TEAM, isAdmin: true }))));
    expect(within(section('You')).getByText(HOME_PAGE.you.admin)).toBeTruthy();
    await press(HOME_PAGE.team.manage);
    await waitFor(() => expect(router.state.location.pathname).toBe('/people'));
  });
});

describe('Home: the empty state', () => {
  it('says there is no team yet, with nothing to press, to a person who can do nothing about it', async () => {
    await openHome(signedIn()); // the fake's default: nobody above, nobody below
    const team = section('Your team');
    expect(within(team).getByRole('heading', { level: 3 }).textContent).toBe(HOME_PAGE.empty.title);
    expect(within(team).getByText(HOME_PAGE.empty.other)).toBeTruthy();
    expect(within(team).queryByRole('list')).toBeNull();
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('gives an admin one primary action, which opens the people admin', async () => {
    const { router } = await openHome(signedIn({}, orgMe(() => ({ ...ORG_ME, isAdmin: true }))));
    expect(within(section('Your team')).getByText(HOME_PAGE.empty.admin)).toBeTruthy();
    const buttons = within(screen.getByRole('main')).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([HOME_PAGE.empty.action]);
    await press(HOME_PAGE.empty.action);
    await waitFor(() => expect(router.state.location.pathname).toBe('/people'));
  });
});

describe('Home: loading and errors', () => {
  it("shows its skeleton after 300 ms, in the page's own sections and busy, then the page once, focused and announced", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, on(WS_ORG_ENDPOINTS['API-340'], () => ready.then(() => IN_A_TEAM)));
    const { router } = await openApp('/me', worker);
    act(() => {
      void router.navigate({ to: '/home' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(HOME_PAGE.title); // the route's title, at once
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual(['You', 'Your team']);
    expect(region?.querySelectorAll('[data-component="card"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(8); // a name and a line per card
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250)); // the skeleton's least time (11 §11.4 rule 4)
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByText('Tech Manager A')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(announced().filter((said) => said === HOME_PAGE.title)).toHaveLength(1);
  });

  it('says it has nothing to show when API-340 fails on the first visit, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, orgMe(() => (up ? IN_A_TEAM : apiError('INTERNAL', 500))));
    await openHome(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(HOME_PAGE.title);
    expect(screen.getByText(HOME_PAGE.failed)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByText('Tech Manager A')).toBeTruthy();
    expect(screen.queryByText(HOME_PAGE.failed)).toBeNull();
    expect(reads(worker)).toBe(2);
  });

  it('keeps what it last read, marked as possibly out of date, when a later visit fails to read it', async () => {
    let up = true;
    const { go } = await openHome(signedIn({}, orgMe(() => (up ? IN_A_TEAM : apiError('INTERNAL', 500)))));
    await go('/me');
    up = false;
    await go('/home');
    expect(screen.getByText(PAGE_STATES.outOfDate)).toBeTruthy();
    expect(screen.getByText('Tech Manager A')).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    await waitFor(() => expect(screen.queryByText(PAGE_STATES.outOfDate)).toBeNull());
  });
});
