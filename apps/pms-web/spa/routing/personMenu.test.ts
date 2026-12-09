// @vitest-environment happy-dom
// The person menu in the signed-in header (09 §3.1; 12 CMP-14 `person`) and sign-out (API-003; UX-30, AZ-51), outside
// staging. personas.test.ts has staging's side: /signed-out leads to the persona picker. Synthetic data only.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT_PAGE } from '../areas/sign-in/copy.ts';
import { TOUR } from '../shared/tour/copy.ts';
import { heading, mountAnnouncer, openApp, unmountAnnouncer } from '../testing/app.ts';
import { SESSION, apiError, noContent, signedIn, type Answer } from '../testing/fakeWorker.ts';
import { PERSON_MENU } from './personMenu.tsx';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

const NAME = SESSION.person.displayName;
const trigger = () => screen.getByRole('button', { name: NAME });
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
    expect(within(menu).getByRole('group').getAttribute('aria-labelledby')).toBeTruthy();
    expect(within(menu).getByRole('group', { name: `${NAME} HR admin Programme owner until Wed 31 Mar 2027` })).toBeTruthy();
    // the tours this person may take come first (shared/tour): everyone's, here, with no manager or admin capability
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([TOUR.menu.everyone, PERSON_MENU.signOut]);
  });

  it('shows the avatar, the name and the main role in the sidebar block, and the name stays the button\'s name', async () => {
    await openApp('/tasks', signedIn({ roles: [{ role: 'hr_admin', validTo: null }, { role: 'programme_owner', validTo: null }] }));
    expect(trigger().textContent).toContain(NAME);
    expect(trigger().textContent).toContain('HR admin');
    expect(trigger().textContent).not.toContain('Programme owner'); // the main role only; the menu lists them all
    expect(trigger().querySelector('[data-component="avatar"]')).not.toBeNull();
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
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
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
});
