// @vitest-environment happy-dom
// The signed-in shell as the app draws it (CMP-64, CMP-65): the sidebar's groups for a session, the section's name in the
// top bar, the remembered rail, Help, the tour row and the view-as chip. The kit's AppShell test covers the frame itself.
import { createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { createQueryClient } from '../queryClient.ts';
import { createAppRouter } from '../router.tsx';
import { TOUR } from '../shared/tour/copy.ts';
import { heading, mountAnnouncer, openApp, unmountAnnouncer } from '../testing/app.ts';
import { SESSION, signedIn } from '../testing/fakeWorker.ts';
import { navGroupsFor } from './nav.ts';
import { SHELL } from './copy.ts';

const STORAGE_KEY = 'pms.nav.collapsed';

/** Open: the full sidebar, with the words. Nothing stored is the closed pill. */
const OPEN = '0';
const pin = () => window.localStorage.setItem(STORAGE_KEY, OPEN);

beforeEach(() => {
  mountAnnouncer();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  window.localStorage.clear();
  document.title = '';
  vi.restoreAllMocks();
});

const sidebar = () => document.querySelector('[data-component="sidebar"]') as HTMLElement;
/** The person's button: named by what it shows, the full name first (then the role, with the words showing); it has no label that could differ from them (WCAG 2.5.3). */
const PERSON_BUTTON = { name: (accessible: string) => accessible.startsWith(SESSION.person.displayName) };
/** The shell's own top bar: a direct child of the content column. On a wide screen it exists only for a state chip or search. */
const topbar = () => document.querySelector<HTMLElement>('[data-component="app-shell"] > div > header');
const links = () => within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');

describe("the sidebar's navigation (09 §3.1)", () => {
  beforeEach(pin); // the words show, so the links are read by name

  it('groups the links under small headings, in the order nav.ts decides, from the session alone', async () => {
    await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const expected = navGroupsFor(['workspace.admin']);
    const lists = within(nav).getAllByRole('list', { name: /.+/ });
    // the Admin menu's own list of links is a list of the nav too, named by its button
    const groups = lists.filter((list) => list.getAttribute('aria-labelledby') !== null);
    expect(groups).toHaveLength(expected.length);
    expected.forEach((group, index) => {
      const list = groups[index] as HTMLElement;
      expect(document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(group.label);
      // a menu is one button in its group, and its links are in the page while it is open
      expect(within(list).queryAllByRole('link').map((link) => link.textContent).concat(within(list).queryAllByRole('button').map((b) => b.textContent))).toEqual(
        expect.arrayContaining(group.items.filter((item) => !('items' in item)).map((item) => item.label)),
      );
    });
  });

  it("shows an admin's settings screens under one Admin item, as links that keep their routes, and keeps them from everyone else", async () => {
    await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    // the main menu: 8 items, the Admin menu among them, closed
    expect(links().map((link) => link.textContent)).toEqual(['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'Insights']);
    const admin = within(sidebar()).getByRole('button', { name: 'Admin' });
    expect(admin.getAttribute('aria-expanded')).toBe('false');
    await act(async () => {
      fireEvent.click(admin);
    });
    const href = (name: string) => within(sidebar()).getByRole('link', { name }).getAttribute('href');
    expect(href('People')).toBe('/people');
    expect(href('Departments')).toBe('/people?view=departments');
    expect(href('Review cycles')).toBe('/reviews?tab=cycles');
    expect(href('Calibration')).toBe('/reviews?tab=calibration');
    expect(href('Grade scale')).toBe('/reviews?tab=grades');
    cleanup();
    await openApp('/home', signedIn());
    expect(within(sidebar()).queryByRole('button', { name: 'Admin' })).toBeNull();
    expect(within(sidebar()).queryByRole('link', { name: 'Calibration' })).toBeNull();
    expect(within(sidebar()).queryByRole('link', { name: 'Departments' })).toBeNull();
    expect(links().map((link) => link.textContent)).toEqual(['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'People']);
  });

  it('marks one item as the current one, the tab an address names where an area has several, and opens the Admin menu that holds it', async () => {
    const { go } = await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    const current = () => links().filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent);
    expect(current()).toEqual(['Home']);
    await go('/reviews?tab=calibration');
    expect(current()).toEqual(['Calibration']);
    expect(within(sidebar()).getByRole('button', { name: 'Admin' }).getAttribute('aria-expanded')).toBe('true');
    await go('/reviews');
    expect(current()).toEqual(['Reviews']);
    await go('/people?view=departments');
    expect(current()).toEqual(['Departments']);
  });

  it('follows a link that carries a query through the app\'s own router, and marks it', async () => {
    unmountAnnouncer(); // App mounts its own
    const { api, system } = signedIn({ capabilities: ['workspace.admin'] });
    const queryClient = createQueryClient();
    const router = createAppRouter({ queryClient, api, system, history: createMemoryHistory({ initialEntries: ['/home'] }) });
    render(h(App, { router, queryClient }));
    await heading('Home');
    await act(async () => {
      fireEvent.click(within(sidebar()).getByRole('button', { name: 'Admin' }));
    });
    await act(async () => {
      fireEvent.click(within(sidebar()).getByRole('link', { name: 'Calibration' }));
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews'));
    expect(router.state.location.search).toMatchObject({ tab: 'calibration' });
    await waitFor(() => expect(links().filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent)).toEqual(['Calibration']));
  });

  it("draws no top bar for a page outside every section: its own heading is the page's name", async () => {
    await openApp('/nowhere', signedIn());
    // the page's own heading says it; the top bar never says the same word twice
    expect(topbar()).toBeNull(); // no bar on a wide screen: the sidebar marks the section, and the page says its own name
    expect(links().filter((link) => link.hasAttribute('aria-current'))).toHaveLength(0);
  });

  it("has no top bar on any page of a wide screen: the section is the sidebar's current item and the page's own heading", async () => {
    const { go } = await openApp('/goals', signedIn());
    expect(topbar()).toBeNull();
    await go('/targets');
    expect(topbar()).toBeNull();
  });

  it("never names the page or the tab in the phone top bar, on any route: the page's own header does", async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const { go } = await openApp('/goals', signedIn({ capabilities: ['workspace.admin'] }));
    const barText = () => (topbar()?.textContent ?? '').replace('Menu', '').trim();
    for (const path of ['/goals', '/reviews?tab=calibration', '/reviews?tab=cycles', '/reviews?tab=grades', '/people?view=departments', '/tasks', '/nowhere']) {
      await go(path);
      const bar = topbar();
      expect(bar, path).not.toBeNull();
      const named = ['Goals', 'Calibration', 'Review cycles', 'Grade scale', 'Departments', 'Tasks', 'Page not found'].filter((name) => barText().includes(name));
      expect(named, path).toEqual([]);
    }
    vi.unstubAllGlobals();
  });

  it('has the mark with its close button, and the person block, in the open sidebar and nowhere else', async () => {
    await openApp('/home', signedIn());
    expect(within(sidebar()).getByRole('link', { name: 'PMS' }).getAttribute('href')).toBe('/home');
    expect(within(sidebar()).getByRole('button', { name: 'Close sidebar' })).toBeTruthy();
    // the person's block is the only one: the top bar's avatar is for narrow screens
    expect(screen.getAllByRole('button', PERSON_BUTTON)).toHaveLength(1);
    expect(within(sidebar()).getByRole('button', PERSON_BUTTON)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Menu$/ })).toBeNull();
  });
});

describe('the pill and the open sidebar', () => {
  const nav = () => document.querySelector('[data-component="app-shell"]')?.getAttribute('data-nav');

  it('is the pill by default, with every link named and the Admin item one icon', async () => {
    await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    expect(nav()).toBe('collapsed');
    expect(screen.getByRole('navigation', { name: 'Main' }).getAttribute('data-collapsed')).toBe('true');
    expect(within(sidebar()).getByRole('button', { name: 'PMS, open sidebar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Goals' })).toBeTruthy(); // every link keeps its name
    expect(within(sidebar()).getByRole('button', { name: 'Admin' }).getAttribute('data-tour')).toBe('shell.admin');
  });

  it('keeps the choice across pages and visits: open, move, open the app afresh; and closing forgets it', async () => {
    const { go } = await openApp('/home', signedIn());
    act(() => fireEvent.click(screen.getByRole('button', { name: 'PMS, open sidebar' })));
    await go('/goals');
    expect(nav()).toBe('expanded');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(OPEN);
    cleanup();
    await openApp('/targets', signedIn());
    expect(nav()).toBe('expanded');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close sidebar' })));
    expect(nav()).toBe('collapsed');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('the person menu in the closed pill', () => {
  it('opens through its tooltip wrapper, and signs out from the same menu', async () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    await openApp('/home', signedIn({ roles: [{ role: 'hr_admin', validTo: null }] }));
    const trigger = within(sidebar()).getByRole('button', PERSON_BUTTON);
    expect(trigger.getAttribute('data-collapsed')).toBe('true');
    act(() => fireEvent.click(trigger));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: `${SESSION.person.displayName} HR admin` })).toBeTruthy();
  });

  it('shows the person\'s name as a tooltip on keyboard focus', async () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    await openApp('/home', signedIn());
    const trigger = within(sidebar()).getByRole('button', PERSON_BUTTON);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      trigger.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText(SESSION.person.displayName)).toBeTruthy();
  });
});

describe('Help, the tour and the view-as state', () => {
  const openPersonMenu = async (): Promise<HTMLElement> => {
    act(() => fireEvent.click(within(sidebar()).getByRole('button', PERSON_BUTTON)));
    return screen.findByRole('menu');
  };

  it('has no Help or tour row in the sidebar: the foot is the person block alone', async () => {
    await openApp('/home', signedIn());
    expect(within(sidebar()).queryByRole('button', { name: SHELL.help })).toBeNull();
    expect(within(sidebar()).queryByRole('button', { name: /tour/i })).toBeNull();
    expect(document.querySelector('[data-tour="shell.tour"], [data-tour="shell.help"]')).toBeNull();
  });

  it('lists the tours this person may take under Help in the person menu, above Sign out, and starts the one chosen', async () => {
    await openApp('/home', signedIn());
    await waitFor(() => expect(sidebar().querySelector('[data-tour="shell.person"]')).not.toBeNull());
    await within(sidebar()).findByRole('button', PERSON_BUTTON);
    // the tours are published once the host has read the preferences
    await waitFor(async () => {
      const menu = await openPersonMenu();
      expect(within(menu).queryAllByRole('menuitem').map((item) => item.textContent)).toEqual([TOUR.menu.everyone, 'Sign out']);
      act(() => fireEvent.keyDown(menu, { key: 'Escape' }));
    });
    const menu = await openPersonMenu();
    expect(within(menu).getByRole('group', { name: SHELL.help })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: TOUR.menu.everyone })).toBeTruthy();
  });

  it('shows no Help section while no tour can start (an admin viewing as someone)', async () => {
    const soon = new Date(Date.now() + 20 * 60_000).toISOString();
    await openApp('/home', signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: soon } }));
    const menu = await openPersonMenu();
    expect(within(menu).queryByRole('group', { name: SHELL.help })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
  });

  it('says that the app is another person\'s once, in the banner, and has no top bar chip saying it again', async () => {
    const soon = new Date(Date.now() + 20 * 60_000).toISOString();
    await openApp('/home', signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: soon } }));
    await waitFor(() => expect(document.querySelector('[data-view-as]')).not.toBeNull());
    expect(document.querySelector('[data-view-as-chip]')).toBeNull();
    expect(screen.getAllByText(/view only/i)).toHaveLength(1);
    expect(topbar()).toBeNull(); // nothing else to hold: no 56 px bar on a wide screen
  });
});
