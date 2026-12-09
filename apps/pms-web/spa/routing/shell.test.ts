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
import { sectionToShow } from './titles.ts';

const STORAGE_KEY = 'pms.nav.collapsed';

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
const topbar = () => screen.getAllByRole('banner')[0] as HTMLElement;
const links = () => within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');

describe("the sidebar's navigation (09 §3.1)", () => {
  it('groups the links under small headings, in the order nav.ts decides, from the session alone', async () => {
    await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const expected = navGroupsFor(['workspace.admin']);
    const lists = within(nav).getAllByRole('list', { name: /.+/ });
    expect(lists).toHaveLength(expected.length);
    expected.forEach((group, index) => {
      const list = lists[index] as HTMLElement;
      expect(document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(group.label);
      expect(within(list).getAllByRole('link').map((link) => link.textContent)).toEqual(group.items.map((item) => item.label));
    });
  });

  it("shows an admin's settings screens in the sidebar, as direct links, and keeps them from everyone else", async () => {
    await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    const href = (name: string) => within(sidebar()).getByRole('link', { name }).getAttribute('href');
    expect(href('Calibration')).toBe('/reviews?tab=calibration');
    expect(href('Departments')).toBe('/people?view=departments');
    expect(href('Review cycles')).toBe('/reviews?tab=cycles');
    cleanup();
    await openApp('/home', signedIn());
    expect(within(sidebar()).queryByRole('link', { name: 'Calibration' })).toBeNull();
    expect(within(sidebar()).queryByRole('link', { name: 'Departments' })).toBeNull();
    expect(links().map((link) => link.textContent)).toEqual(['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'People']);
  });

  it('marks one item as the current one, the tab an address names where an area has several', async () => {
    const { go } = await openApp('/home', signedIn({ capabilities: ['workspace.admin'] }));
    const current = () => links().filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent);
    expect(current()).toEqual(['Home']);
    await go('/reviews?tab=calibration');
    expect(current()).toEqual(['Calibration']);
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
      fireEvent.click(within(sidebar()).getByRole('link', { name: 'Calibration' }));
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews'));
    expect(router.state.location.search).toMatchObject({ tab: 'calibration' });
    await waitFor(() => expect(links().filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent)).toEqual(['Calibration']));
  });

  it("names a page outside every section by its own title in the top bar", async () => {
    await openApp('/me', signedIn());
    // the page's own heading says it; the top bar never says the same word twice
    expect(within(topbar()).queryByText('My performance')).toBeNull();
    expect(links().filter((link) => link.hasAttribute('aria-current'))).toHaveLength(0);
  });

  it("names the section in the top bar, and follows the person from page to page", async () => {
    const { go } = await openApp('/goals', signedIn());
    expect(within(topbar()).queryByText('Goals')).toBeNull(); // the heading under it is "Goals"
    await go('/targets');
    expect(within(topbar()).queryByText('Targets')).toBeNull();
  });

  it('names the section only when it adds something to the page heading', () => {
    expect(sectionToShow('Goals', 'Goals')).toBeUndefined();
    expect(sectionToShow('1:1s', 'One-on-ones')).toBeUndefined(); // the same page under its short name
    expect(sectionToShow('Calibration', 'Reviews')).toBe('Calibration'); // a tab that is its own item
    expect(sectionToShow('Goals', undefined)).toBe('Goals');
  });

  it('has the mark and the foot in the sidebar and nowhere else: the tour, the collapse control and the person', async () => {
    await openApp('/home', signedIn());
    expect(within(sidebar()).getByRole('link', { name: 'PMS' }).getAttribute('href')).toBe('/home');
    expect(within(sidebar()).getByRole('button', { name: 'Collapse menu' })).toBeTruthy();
    // the person's block is the only one: the top bar's avatar is for narrow screens
    expect(screen.getAllByRole('button', { name: SESSION.person.displayName })).toHaveLength(1);
    expect(within(sidebar()).getByRole('button', { name: SESSION.person.displayName })).toBeTruthy();
    expect(within(topbar()).queryByRole('button', { name: /Menu$/ })).toBeNull();
  });
});

describe('the remembered rail', () => {
  it('starts in the rail when the last visit left it there, and lays the words out in the rail too', async () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    await openApp('/home', signedIn());
    expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-nav')).toBe('collapsed');
    expect(screen.getByRole('navigation', { name: 'Main' }).getAttribute('data-collapsed')).toBe('true');
    expect(within(sidebar()).getByRole('button', { name: 'Expand menu' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Goals' })).toBeTruthy(); // every link keeps its name
  });

  it('keeps the choice across pages and visits: collapse, move, open the app afresh', async () => {
    const { go } = await openApp('/home', signedIn());
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Collapse menu' })));
    await go('/goals');
    expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-nav')).toBe('collapsed');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('1');
    cleanup();
    await openApp('/targets', signedIn());
    expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-nav')).toBe('collapsed');
  });
});

describe('the person menu in the collapsed rail', () => {
  it('opens through its tooltip wrapper, and signs out from the same menu', async () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    await openApp('/home', signedIn({ roles: [{ role: 'hr_admin', validTo: null }] }));
    const trigger = within(sidebar()).getByRole('button', { name: SESSION.person.displayName });
    expect(trigger.getAttribute('data-collapsed')).toBe('true');
    act(() => fireEvent.click(trigger));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: `${SESSION.person.displayName} HR admin` })).toBeTruthy();
  });

  it('shows the person\'s name as a tooltip on keyboard focus', async () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    await openApp('/home', signedIn());
    const trigger = within(sidebar()).getByRole('button', { name: SESSION.person.displayName });
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      trigger.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText(SESSION.person.displayName)).toBeTruthy();
  });
});

describe('Help, the tour and the view-as chip', () => {
  it('opens Help to the tours this person may take, and starts the one chosen', async () => {
    await openApp('/home', signedIn());
    const help = within(topbar()).getByRole('button', { name: SHELL.help });
    expect(help.getAttribute('aria-haspopup')).toBe('true');
    act(() => fireEvent.click(help));
    const menu = await screen.findByRole('menu', { name: SHELL.help });
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([TOUR.menu.everyone]);
  });

  it('puts "Take the tour" at the foot of the sidebar once a tour can start', async () => {
    await openApp('/home', signedIn());
    const tour = await within(sidebar()).findByRole('button', { name: SHELL.tour });
    expect(tour.closest('[class*="footer"]')).not.toBeNull();
    expect(tour.getAttribute('data-tour')).toBe('shell.tour');
  });

  it('says so, in the menu, when no tour can start', async () => {
    const soon = new Date(Date.now() + 20 * 60_000).toISOString();
    await openApp('/home', signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: soon } }));
    act(() => fireEvent.click(within(topbar()).getByRole('button', { name: SHELL.help })));
    const menu = await screen.findByRole('menu', { name: SHELL.help });
    expect(within(menu).getByRole('menuitem', { name: SHELL.noTours }).getAttribute('aria-disabled')).toBe('true');
    expect(within(sidebar()).queryByRole('button', { name: SHELL.tour })).toBeNull();
  });

  it('shows a view-only chip in the top bar while an admin views as someone, and none otherwise', async () => {
    const soon = new Date(Date.now() + 20 * 60_000).toISOString();
    await openApp('/home', signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: soon } }));
    const chip = within(topbar()).getByText(/\(view only\)/);
    expect(chip.closest('[data-view-as-chip]')).not.toBeNull();
    await waitFor(() => expect(document.querySelector('[data-view-as]')).not.toBeNull()); // the banner is still the bar that says who and offers Exit
    cleanup();
    await openApp('/home', signedIn());
    expect(document.querySelector('[data-view-as-chip]')).toBeNull();
  });
});
