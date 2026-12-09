// @vitest-environment happy-dom
// SCR-01 outside staging: the provider's button, its outcome pages, and where sign-in returns (09 §3.10, §4.1; 08 §8.2).
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heading, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { HEALTHY, apiError, json, signedOut, type Answer } from '../../testing/fakeWorker.ts';
import {
  OUTCOME_ACTIONS,
  OUTCOME_PAGES,
  SESSION_ENDED_PAGE,
  SIGNED_OUT_PAGE,
  SIGNING_IN,
  SIGN_IN_PAGE,
} from './copy.ts';
import { CLOSING } from './landing/copy.ts';
import { browser, loginUrl } from './useSignIn.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

/** API-167 from a deployment that serves the provider's sign-in, and from one still waiting for its OAuth client. */
const OPTIONS = 'GET /auth/options';
const served = (answers: Record<string, Answer> = {}) => signedOut({ [OPTIONS]: () => json({ google: true }), ...answers });
const notSetUp = (answers: Record<string, Answer> = {}) => signedOut({ [OPTIONS]: () => json({ google: false }), ...answers });

/** Leaving the SPA, caught: the page stays as it would until the browser has left. */
const leaving = () => vi.spyOn(browser, 'assign').mockImplementation(() => {});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe("API-001's address (08 §8.2)", () => {
  it.each([
    [undefined, '/auth/login'],
    ['/me', '/auth/login?return=%2Fme'],
    ['/tasks?status=overdue#due', '/auth/login?return=%2Ftasks%3Fstatus%3Doverdue%23due'],
    ['//elsewhere.test/me', '/auth/login'],
    ['/\\elsewhere.test', '/auth/login'],
    ['https://elsewhere.test/', '/auth/login'],
    ['me', '/auth/login'],
  ])('with return %j is %s', (returnTo, url) => {
    expect(loginUrl(returnTo)).toBe(url);
  });
});

describe('the sign-in page (SCR-01)', () => {
  it("has the provider's button and nothing else to press, and no staging content (08 §A4.1a, guard 5)", async () => {
    const worker = served();
    await openApp('/sign-in', worker);
    expect(screen.getByText(SIGN_IN_PAGE.lead)).toBeTruthy();
    expect(screen.getByText(SIGN_IN_PAGE.note)).toBeTruthy();
    // the hero's button, and the closing section's quiet repeat of it under its own name
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      SIGN_IN_PAGE.action,
      CLOSING.action,
    ]);
    expect(screen.getByRole('button', { name: SIGN_IN_PAGE.action }).getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByText(SIGN_IN_PAGE.notSetUp)).toBeNull();
    expect(document.querySelector('[data-staging-only]')).toBeNull();
    expect(worker.calls).toEqual([]); // no session read, no persona list, nothing until a press
  });

  it("holds the button, with the reason as its description, once the deployment says it doesn't serve the provider's sign-in", async () => {
    const assign = leaving();
    const worker = notSetUp();
    const { router } = await openApp('/sign-in?return=%2Fgoals', worker);
    press(SIGN_IN_PAGE.action);
    const reason = await screen.findByText(SIGN_IN_PAGE.notSetUp, { selector: 'p' });
    const button = screen.getByRole('button', { name: SIGN_IN_PAGE.action });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBe(reason.id);
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toEqual({ return: '/goals' });
    expect([...worker.calls].sort()).toEqual([OPTIONS, 'GET /healthz']);
    press(SIGN_IN_PAGE.action);
    await act(async () => {});
    expect(worker.calls).toHaveLength(2); // a held button checks nothing more and goes nowhere
    expect(assign).not.toHaveBeenCalled();
  });

  it("goes ahead when the deployment's answer doesn't arrive: only its own no holds a sign-in back", async () => {
    const assign = leaving();
    await openApp('/sign-in', signedOut()); // API-167 answers 404, as a Worker from before it would
    press(SIGN_IN_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
    expect(screen.queryByText(SIGN_IN_PAGE.notSetUp)).toBeNull();
  });

  it('checks the service first, then leaves for API-001 with the page to come back to, busy until it leaves', async () => {
    const assign = leaving();
    let answer = () => {};
    const health: Answer = () =>
      new Promise((resolve) => {
        answer = () => resolve(json(HEALTHY));
      });
    const worker = served({ 'GET /healthz': health });
    await openApp('/sign-in?return=%2Ftasks%3Fstatus%3Doverdue', worker);
    press(SIGN_IN_PAGE.action);
    const busy = await screen.findByRole('button', { name: SIGNING_IN });
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect([...worker.calls].sort()).toEqual([OPTIONS, 'GET /healthz']); // asked together, at the press
    expect(assign).not.toHaveBeenCalled();
    act(() => answer());
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login?return=%2Ftasks%3Fstatus%3Doverdue'));
    expect(screen.getByRole('button', { name: SIGNING_IN })).toBe(busy);
  });

  it("leaves for API-001 from the closing section's button too, with the page to come back to", async () => {
    const assign = leaving();
    await openApp('/sign-in?return=%2Fgoals', served());
    press(CLOSING.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login?return=%2Fgoals'));
  });

  it('frees the button when Back restores the page from the back/forward cache', async () => {
    const assign = leaving();
    await openApp('/sign-in', signedOut());
    press(SIGN_IN_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: SIGNING_IN })).toBeTruthy();
    act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })));
    expect(screen.getByRole('button', { name: SIGN_IN_PAGE.action }).getAttribute('aria-disabled')).toBeNull();
  });

  it('drops a return the contract refuses, so sign-in lands on Home (08 §8.2)', async () => {
    const assign = leaving();
    const { router } = await openApp('/sign-in?return=%2F%2Felsewhere.test', signedOut());
    expect(router.state.matches.at(-1)?.search).toEqual({}); // the validated search, not the address's
    press(SIGN_IN_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
  });

  it.each([
    ['QUOTA_EXHAUSTED', 'paused', () => apiError('QUOTA_EXHAUSTED', 429)],
    ['a quota at 100 %', 'paused', () => json({ ...HEALTHY, quotaPct: 100 })],
    ['MAINTENANCE', 'locked', () => apiError('MAINTENANCE', 503)],
  ] as const)('shows the outcome page, without leaving, when the health check reports %s (09 §3.10)', async (_, reason, health) => {
    const assign = leaving();
    const { router } = await openApp('/sign-in', signedOut({ 'GET /healthz': health }));
    press(SIGN_IN_PAGE.action);
    const h1 = await heading(OUTCOME_PAGES[reason].title);
    expect(router.state.location.pathname).toBe('/no-access');
    expect(router.state.location.search).toEqual({ reason });
    expect(document.activeElement).toBe(h1);
    expect(assign).not.toHaveBeenCalled();
  });

  it('stays on the page when the health check has no answer: the notice bar says so, and the button is free', async () => {
    const assign = leaving();
    const { router } = await openApp(
      '/sign-in',
      signedOut({ 'GET /healthz': () => Promise.reject(new TypeError('Failed to fetch')) }),
    );
    press(SIGN_IN_PAGE.action);
    await waitFor(() => expect(document.querySelector('[data-component="notice"][data-kind="network"]')).not.toBeNull());
    expect(screen.getByRole('button', { name: SIGN_IN_PAGE.action }).getAttribute('aria-disabled')).toBeNull();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(assign).not.toHaveBeenCalled();
  });

  it("goes ahead when the health check answers with a body this build doesn't know", async () => {
    const assign = leaving();
    await openApp('/sign-in', signedOut({ 'GET /healthz': () => json({ status: 'ok' }) }));
    press(SIGN_IN_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
  });
});

describe('the outcome pages (09 §4.1)', () => {
  it.each(Object.entries(OUTCOME_PAGES))('shows reason=%s by its title, body and action', async (reason, page) => {
    await openApp(`/no-access?reason=${reason}`, signedOut());
    const h1 = await heading(page.title);
    expect(h1.closest('main')).not.toBeNull();
    expect(screen.getByText(page.body)).toBeTruthy();
    expect(document.title).toBe(`${page.title} · PMS`);
    const buttons = screen.queryAllByRole('button');
    if (page.action === null) expect(buttons).toEqual([]); // a pause ends at 05:30 IST: nothing to press now
    else expect(buttons).toEqual([screen.getByRole('button', { name: OUTCOME_ACTIONS[page.action] })]);
  });

  it.each(['/no-access', '/no-access?reason=elsewhere', '/no-access?reason=1'])(
    'reads %s as "failed", never echoing the address',
    async (path) => {
      await openApp(path, signedOut());
      expect(await heading(OUTCOME_PAGES.failed.title)).toBeTruthy();
      expect(document.body.textContent).not.toContain('elsewhere');
    },
  );

  it("runs sign-in again from an outcome's action, which lands on Home", async () => {
    const assign = leaving();
    await openApp('/no-access?reason=no_access', signedOut());
    press(OUTCOME_ACTIONS['different-account']);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
  });

  it("sends an outcome's action to the sign-in page, which says why, where the deployment doesn't serve the provider's sign-in", async () => {
    const assign = leaving();
    const { router } = await openApp('/session-ended?return=%2Fgoals', notSetUp());
    press(SESSION_ENDED_PAGE.action);
    expect(await screen.findByText(SIGN_IN_PAGE.notSetUp, { selector: 'p' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(router.state.location.search).toEqual({ return: '/goals' });
    expect(assign).not.toHaveBeenCalled();
  });

  it('shows /signed-out, whose Sign in again lands on Home (UX-30)', async () => {
    const assign = leaving();
    await openApp('/signed-out', signedOut());
    expect(await heading(SIGNED_OUT_PAGE.title)).toBeTruthy();
    expect(screen.getByText(SIGNED_OUT_PAGE.body)).toBeTruthy();
    press(SIGNED_OUT_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
  });

  it('shows /session-ended, whose Sign in again returns to the page the person was on (D84)', async () => {
    const assign = leaving();
    await openApp('/session-ended?return=%2Ftasks%3Fstatus%3Doverdue', signedOut());
    expect(await heading(SESSION_ENDED_PAGE.title)).toBeTruthy();
    press(SESSION_ENDED_PAGE.action);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login?return=%2Ftasks%3Fstatus%3Doverdue'));
  });
});
