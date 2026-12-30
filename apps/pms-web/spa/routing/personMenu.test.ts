// @vitest-environment happy-dom
// The person menu in the signed-in header (09 §3.1; 12 CMP-14 `person`) and sign-out (API-003; UX-30, AZ-51), outside
// staging. personas.test.ts has staging's side: /signed-out leads to the persona picker. Synthetic data only.
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT_PAGE } from '../areas/sign-in/copy.ts';
import { TOUR } from '../shared/tour/copy.ts';
import { heading, mountAnnouncer, openApp, unmountAnnouncer } from '../testing/app.ts';
import { SESSION, apiError, noContent, signedIn, type Answer } from '../testing/fakeWorker.ts';
import { PERSON_MENU } from './copy.ts';

beforeEach(() => {
  mountAnnouncer();
  // the sidebar is the icon rail unless it is pinned open ('0'); these tests read the person's block with its words
  window.localStorage.setItem('pms.nav.collapsed', '0');
});
afterEach(() => {
  cleanup();
  toast.clear(); // the toast queue outlives a render
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

const NAME = SESSION.person.displayName;
// the button is named by what it shows: the full name first, then (with the words showing) the role; alone, the avatar carries the name
const startsWithName = (accessible: string): boolean => accessible.startsWith(NAME);
const trigger = () => screen.getByRole('button', { name: startsWithName });
const openMenu = () => act(() => fireEvent.click(trigger()));
const signOut = () => act(() => fireEvent.click(screen.getByRole('menuitem', { name: PERSON_MENU.signOut })));
const sessionReads = (calls: string[]) => calls.filter((call) => call === 'GET /api/v1/session').length;

describe('the person menu (09 §3.1)', () => {
  it('names the person on its trigger, and lists the roles held with their end dates above the tour and Sign out', async () => {
    await openApp(
      '/tasks',
      signedIn({ roles: [{ role: 'hr_admin', validTo: null }, { role: 'programme_owner', validTo: '2027-03-31' }] }),
    );
    expect(trigger().closest('[data-component="sidebar"]')).not.toBeNull(); // the block at the foot of the sidebar
    expect(trigger().getAttribute('aria-haspopup')).toBe('true');
    openMenu();
    const menu = screen.getByRole('menu');
    // the section is labelled by its header, so the name and the roles are heard with the item
    const identity = within(menu).getByRole('group', { name: `${NAME} HR admin Programme owner until Wed 31 Mar 2027` });
    expect(identity.getAttribute('aria-labelledby')).toBeTruthy();
    // the Help section lists the tours this person may take (shared/tour): everyone's, here, with no manager or admin capability; Sign out is last
    expect(within(within(menu).getByRole('group', { name: 'Help' })).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([TOUR.menu.everyone]);
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([TOUR.menu.everyone, PERSON_MENU.signOut]);
  });

  it("shows the signed-in person's own PMS employee ID under their name, and no line for a session without one", async () => {
    await openApp('/tasks', signedIn({ person: { ...SESSION.person, pmsEmployeeId: 'PMS-90001' } }));
    openMenu();
    expect(within(screen.getByRole('menu')).getByText(PERSON_MENU.employeeId('PMS-90001'))).toBeTruthy();
    cleanup();
    await openApp('/tasks', signedIn());
    openMenu();
    expect(screen.getByRole('menu').textContent).not.toContain('Employee ID');
  });

  it('is named by what it shows, with no label of its own that could differ from the initials and name (WCAG 2.5.3, axe label-content-name-mismatch)', async () => {
    await openApp('/tasks', signedIn({ capabilities: ['workspace.admin'] }));
    expect(trigger().hasAttribute('aria-label')).toBe(false);
    expect(trigger().hasAttribute('aria-labelledby')).toBe(false);
    // the full name first, then the role: a screen reader still hears who it is
    expect(screen.getByRole('button', { name: `${NAME} ${PERSON_MENU.admin}` })).toBe(trigger());
    // the avatar's initials are decoration here: the name is written beside them
    expect(trigger().querySelector('[data-component="avatar"]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the avatar, the name and the main role in the sidebar block, and the name starts the button\'s name', async () => {
    await openApp('/tasks', signedIn({ roles: [{ role: 'hr_admin', validTo: null }, { role: 'programme_owner', validTo: null }], capabilities: ['workspace.admin'] }));
    expect(trigger().textContent).toContain(NAME);
    expect(trigger().textContent).toContain(PERSON_MENU.admin); // an admin says Admin; the menu lists the roles held
    expect(trigger().textContent).not.toContain('Programme owner');
    expect(trigger().querySelector('[data-component="avatar"]')).not.toBeNull();
  });

  it('says Manager under the name of anyone with reports, and Admin for an admin even when they have reports too', async () => {
    await openApp('/tasks', signedIn({ capabilities: ['workspace.manager'] }));
    expect(trigger().textContent).toContain(PERSON_MENU.manager);
    cleanup();
    await openApp('/tasks', signedIn({ capabilities: ['workspace.manager', 'workspace.admin'] }));
    expect(trigger().textContent).toContain(PERSON_MENU.admin);
    expect(trigger().textContent).not.toContain(PERSON_MENU.manager);
  });

  it('says "Team member" under the name of someone who holds no role', async () => {
    await openApp('/tasks', signedIn());
    expect(trigger().textContent).toContain(PERSON_MENU.noRole);
  });

  it('offers no tour while an admin views as someone', async () => {
    const soon = new Date(Date.now() + 20 * 60_000).toISOString();
    await openApp('/tasks', signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: soon } }));
    openMenu();
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([PERSON_MENU.signOut]);
  });

  it('shows the name alone when the person holds no role', async () => {
    await openApp('/tasks', signedIn());
    openMenu();
    expect(within(screen.getByRole('menu')).getByRole('group', { name: NAME })).toBeTruthy();
  });
});

describe('signing out (API-003; UX-30, AZ-51)', () => {
  it('ends the session at the API, then shows /signed-out in place of the page and keeps nothing it read', async () => {
    const worker = signedIn({}, { 'POST /auth/logout': () => noContent() });
    const { router, history, queryClient } = await openApp('/tasks', worker);
    openMenu();
    signOut();
    expect(await heading(SIGNED_OUT_PAGE.title)).toBeTruthy();
    const logout = worker.requests.find((request) => request.url === '/auth/logout');
    expect(logout?.init.method).toBe('POST');
    expect(new Headers(logout?.init.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(router.state.location.pathname).toBe('/signed-out');
    expect(history.length).toBe(1); // replaced: Back doesn't return to the signed-in page
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: startsWithName })).toBeNull();
    // the next signed-in page asks who is signed in again
    expect(sessionReads(worker.calls)).toBe(1);
    await act(() => router.navigate({ to: '/tasks' }));
    expect(await heading('My tasks')).toBeTruthy();
    expect(sessionReads(worker.calls)).toBe(2);
  });

  it.each<[string, Answer]>([
    ['no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a refusal', () => apiError('RATE_LIMITED', 429)],
  ])('stays signed in, on the same page, after %s', async (_, answer) => {
    const worker = signedIn({}, { 'POST /auth/logout': answer });
    const { router, queryClient } = await openApp('/tasks', worker);
    openMenu();
    signOut();
    await waitFor(() => expect(trigger().hasAttribute('data-pending')).toBe(false));
    expect(worker.calls).toContain('POST /auth/logout');
    expect(router.state.location.pathname).toBe('/tasks');
    expect(queryClient.getQueryData(['session'])).toBeTruthy();
  });

  it('says so, in a toast, when the API refuses to sign the person out; no answer is the notice bar\'s to say', async () => {
    const refused = signedIn({}, { 'POST /auth/logout': () => apiError('RATE_LIMITED', 429) });
    await openApp('/tasks', refused);
    openMenu();
    signOut();
    expect((await screen.findAllByText(PERSON_MENU.signOutFailed)).length).toBeGreaterThan(0);
    cleanup();
    toast.clear();
    const silent = signedIn({}, { 'POST /auth/logout': () => Promise.reject(new TypeError('Failed to fetch')) });
    await openApp('/tasks', silent);
    openMenu();
    signOut();
    await waitFor(() => expect(trigger().hasAttribute('data-pending')).toBe(false));
    expect(document.querySelector('[data-component="toast"]')).toBeNull(); // the region draws nothing while there is no toast
  });
});

describe('the person block in the collapsed rail', () => {
  beforeEach(() => window.localStorage.setItem('pms.nav.collapsed', '1'));
  afterEach(() => window.localStorage.clear());

  it('is the avatar alone in a square, named by the person\'s name, with the name as a tooltip beside it', async () => {
    await openApp('/tasks', signedIn());
    expect(trigger().closest('[data-component="sidebar"]')).not.toBeNull();
    expect(trigger().getAttribute('data-collapsed')).toBe('true');
    // no label on the button itself (it would differ from the initials it shows); the avatar is the image that names it
    expect(trigger().hasAttribute('aria-label')).toBe(false);
    expect(within(trigger()).getByRole('img', { name: NAME })).toBeTruthy();
    expect(screen.getByRole('button', { name: NAME })).toBe(trigger());
    expect(trigger().textContent).not.toContain(NAME); // the avatar's initials only: no name, role or chevron
    expect([...trigger().children].map((child) => child.getAttribute('data-component'))).toEqual(['avatar']);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      trigger().focus();
    });
    const tip = await screen.findByRole('tooltip');
    expect(within(tip).getByText(NAME)).toBeTruthy();
    expect(tip.dataset['placement']).toBe('right');
  });
});

describe('the top bar\'s avatar, on a narrow screen', () => {
  it('has the person\'s name as its label and as a tooltip on keyboard focus, as the rail\'s does', async () => {
    const query = (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} });
    vi.spyOn(window, 'matchMedia').mockImplementation(query as never);
    await openApp('/tasks', signedIn());
    const avatar = screen.getAllByRole('banner')[0]?.querySelector('[data-tour="shell.person"]') as HTMLElement;
    expect(avatar.hasAttribute('aria-label')).toBe(false);
    expect(within(avatar).getByRole('img', { name: NAME })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: NAME }).includes(avatar)).toBe(true);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      avatar.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText(NAME)).toBeTruthy();
  });
});
