// @vitest-environment happy-dom
// Staging's persona sign-in (08 §A4.1a, WI-LL-55) as staging's build has it. Vitest runs `vi.hoisted` before the
// imports, so the router is built with staging's routes, as Vite fixes the mode before the app's modules run.
// router.test.ts checks the other side: no step-up route and no banner outside staging. Synthetic data only.
import type { PersonaList } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announced, heading, mountAnnouncer, mountApp, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { PERSON_MENU } from '../../routing/personMenu.tsx';
import { SESSION, apiError, json, noContent, signedIn, signedOut, type Answer } from '../../testing/fakeWorker.ts';
import { OUTCOME_PAGES, SESSION_ENDED_PAGE, SIGNED_OUT_PAGE, SIGNING_IN, SIGN_IN_PAGE, STEP_UP_TITLE } from './copy.ts';
import { PERSONA_COPY, PERSONA_MESSAGES } from './personas.tsx';
import { browser } from './useSignIn.ts';

vi.hoisted(() => vi.stubEnv('MODE', 'staging'));

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

/** API-163's answer: synthetic personas, out of the picker's order on purpose. */
const PERSONAS: PersonaList = {
  googleSignIn: false,
  items: [
    { key: 'marketing_member', label: 'Marketing team member', team: 'marketing', roles: [] },
    { key: 'tech_manager', label: 'Tech manager', team: 'tech', roles: [] },
    { key: 'hr_admin', label: 'HR administrator', team: 'hr_and_admin', roles: [] },
    { key: 'tech_member', label: 'Tech team member', team: 'tech', roles: [] },
  ],
};

const CODE = 'a-synthetic-code';
const BANNER = 'Staging — synthetic data';

/** A staging Worker before sign-in: the persona list, the health check, and whatever else the test answers. */
const staging = (answers: Record<string, Answer> = {}, list: PersonaList = PERSONAS) =>
  signedOut({ 'GET /auth/personas': () => json(list), ...answers });

const leaving = () => vi.spyOn(browser, 'assign').mockImplementation(() => {});
const trigger = () => document.querySelector<HTMLElement>('[data-component="select"] button') as HTMLElement;
const codeField = () => screen.getByLabelText(PERSONA_COPY.accessCode);
const reservedLine = () => document.querySelector('[data-part="form-message"]');
const nameOf = (el: Element) => document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent;
const describedBy = (el: Element) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);

function choose(label: string): void {
  act(() => fireEvent.click(trigger()));
  act(() => fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: label })));
}

function signInAs(label: string, code = CODE): void {
  choose(label);
  fireEvent.change(codeField(), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: PERSONA_COPY.signIn }));
}

describe('a staging build (08 §A4.1a, guard 5)', () => {
  it('has the step-up route, and the environment banner on the public pages, marked as staging-only', async () => {
    const { router } = await openApp('/sign-in', staging());
    expect(Object.keys(router.routesByPath)).toContain('/sign-in/step-up');
    const banner = screen.getByText(BANNER).closest('[data-component="banner"]');
    expect(banner?.getAttribute('data-kind')).toBe('environment');
    expect(banner?.hasAttribute('data-staging-only')).toBe(true);
    expect(banner?.closest('header')).toBeNull();
  });

  it('shows the banner in the signed-in shell as well', async () => {
    await openApp('/tasks', signedIn());
    expect(screen.getByText(BANNER).closest('[data-staging-only]')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it("switches persona: Sign out in the person menu, then /signed-out's action leads to the picker, not the held button", async () => {
    const worker = signedIn({}, { 'POST /auth/logout': () => noContent(), 'GET /auth/personas': () => json(PERSONAS) });
    const { router } = await openApp('/tasks', worker);
    act(() => fireEvent.click(screen.getByRole('button', { name: SESSION.person.displayName })));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: PERSON_MENU.signOut })));
    expect(await heading(SIGNED_OUT_PAGE.title)).toBeTruthy();
    expect(screen.queryByRole('button', { name: SIGNED_OUT_PAGE.action })).toBeNull();
    expect(screen.getByRole('link', { name: SIGNED_OUT_PAGE.action }).getAttribute('href')).toBe('/sign-in');
    await act(() => router.navigate({ href: '/sign-in' }));
    expect(await heading(SIGN_IN_PAGE.title)).toBeTruthy();
    expect(trigger().textContent).toBe(PERSONA_COPY.choose);
  });

  it("after a session ends mid-visit, /session-ended's action leads to the picker, with the page to come back to", async () => {
    const worker = signedIn({}, { 'GET /auth/personas': () => json(PERSONAS) });
    const { router } = await openApp('/tasks', worker);
    act(() => worker.system.report({ answered: true, ok: false, write: false, failure: 'session-ended' }));
    expect(await heading(SESSION_ENDED_PAGE.title)).toBeTruthy();
    expect(screen.queryByRole('button', { name: SESSION_ENDED_PAGE.action })).toBeNull();
    const action = screen.getByRole('link', { name: SESSION_ENDED_PAGE.action }).getAttribute('href') ?? '';
    expect(action).toBe('/sign-in?return=%2Ftasks');
    await act(() => router.navigate({ href: action }));
    expect(await heading(SIGN_IN_PAGE.title)).toBeTruthy();
    expect(router.state.location.search).toEqual({ return: '/tasks' });
    expect(trigger().textContent).toBe(PERSONA_COPY.choose);
  });
});

describe("SCR-01's persona picker (08 §A4.1a)", () => {
  it('waits for the list, so the picker paints once, ready (LS-5)', async () => {
    let answer = () => {};
    const list = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = staging({ 'GET /auth/personas': () => list.then(() => json(PERSONAS)) });
    mountApp('/sign-in', worker);
    await waitFor(() => expect(worker.calls).toContain('GET /auth/personas'));
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    act(() => answer());
    await heading(SIGN_IN_PAGE.title);
    act(() => fireEvent.click(trigger()));
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(PERSONAS.items.length);
    expect(worker.calls.filter((call) => call === 'GET /auth/personas')).toHaveLength(1);
  });

  it("groups the personas by team in the seed's order, under the provider's button held with its reason", async () => {
    const assign = leaving();
    const worker = staging();
    await openApp('/sign-in', worker);
    expect(trigger().closest('[data-staging-only]')).not.toBeNull();
    expect(trigger().textContent).toBe(PERSONA_COPY.choose);
    act(() => fireEvent.click(trigger()));
    const groups = within(screen.getByRole('listbox')).getAllByRole('group');
    expect(groups.map(nameOf)).toEqual(['Tech', 'Marketing', 'HR and administration']);
    expect(within(groups[0] as HTMLElement).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Tech manager',
      'Tech team member',
    ]);
    act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));

    const provider = screen.getByRole('button', { name: SIGN_IN_PAGE.action });
    expect(provider.getAttribute('aria-disabled')).toBe('true');
    expect(describedBy(provider)).toEqual([PERSONA_COPY.googleHeld]);
    fireEvent.click(provider);
    expect(worker.calls).not.toContain('GET /healthz');
    expect(assign).not.toHaveBeenCalled();
  });

  it("frees the provider's button once staging's OAuth client is set up", async () => {
    const assign = leaving();
    await openApp('/sign-in?return=%2Fme', staging({}, { ...PERSONAS, googleSignIn: true }));
    const provider = screen.getByRole('button', { name: SIGN_IN_PAGE.action });
    expect(provider.getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByText(PERSONA_COPY.googleHeld)).toBeNull();
    fireEvent.click(provider);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login?return=%2Fme'));
  });

  it.each([
    ['NOT_FOUND', 404, PERSONA_MESSAGES.notHere],
    ['RATE_LIMITED', 429, PERSONA_MESSAGES.tooMany],
    ['INTERNAL_ERROR', 500, PERSONA_MESSAGES.listFailed],
  ] as const)('says why on the reserved line when the list answers %s, with nothing to choose', async (code, status, text) => {
    await openApp('/sign-in', staging({ 'GET /auth/personas': () => apiError(code, status) }));
    expect(reservedLine()?.textContent).toBe(text);
    act(() => fireEvent.click(trigger()));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger().textContent).toBe(PERSONA_COPY.choose);
    // held as well: without staging's OAuth client, /auth/login answers an error page, not a sign-in
    expect(screen.getByRole('button', { name: SIGN_IN_PAGE.action }).getAttribute('aria-disabled')).toBe('true');
  });

  it('asks for a persona, then the code, as inline errors at the field, with focus there (D97)', async () => {
    const worker = staging();
    await openApp('/sign-in', worker);
    fireEvent.click(screen.getByRole('button', { name: PERSONA_COPY.signIn }));
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
    expect(describedBy(trigger())).toContain(PERSONA_MESSAGES.choosePersona);
    expect(trigger().closest('[data-component="select"]')?.hasAttribute('data-invalid')).toBe(true);

    choose('Tech manager');
    fireEvent.click(screen.getByRole('button', { name: PERSONA_COPY.signIn }));
    await waitFor(() => expect(document.activeElement).toBe(codeField()));
    expect(codeField().getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(codeField())).toContain(PERSONA_MESSAGES.enterCode);
    expect(reservedLine()?.textContent).toBe('');
    expect(worker.calls).not.toContain('POST /auth/persona');
  });

  it('announces the error when Enter in the code field leaves focus where it is', async () => {
    await openApp('/sign-in', staging());
    choose('Tech manager');
    act(() => codeField().focus());
    fireEvent.submit(codeField().closest('form') as HTMLFormElement);
    await waitFor(() => expect(announced()).toContain(PERSONA_MESSAGES.enterCode));
    expect(document.activeElement).toBe(codeField());
  });

  it('signs in with API-164: the key, the code, the mode and the return, once (Idempotency-Key), then loads the return', async () => {
    const assign = leaving();
    let answer = () => {};
    const worker = staging({
      'POST /auth/persona': () =>
        new Promise((resolve) => {
          answer = () => resolve(noContent());
        }),
    });
    await openApp('/sign-in?return=%2Fme', worker);
    signInAs('Tech manager');
    expect(await screen.findByRole('button', { name: SIGNING_IN })).toBeTruthy();
    await waitFor(() => expect(worker.calls).toContain('POST /auth/persona'));
    const request = worker.requests.find((sent) => sent.url === '/auth/persona');
    expect(request?.body).toEqual({ key: 'tech_manager', accessCode: CODE, mode: 'login', returnTo: '/me' });
    expect(new Headers(request?.init.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    act(() => answer());
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/me'));
  });

  it('lands on Home without a return', async () => {
    const assign = leaving();
    await openApp('/sign-in', staging({ 'POST /auth/persona': () => noContent() }));
    signInAs('HR administrator');
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/home'));
  });

  it("says a wrong code on the reserved line, not as the field's error, since only the server knows it (D97)", async () => {
    const worker = staging({ 'POST /auth/persona': () => apiError('UNAUTHENTICATED', 401) });
    const { router } = await openApp('/sign-in', worker);
    signInAs('Tech manager', 'not-the-code');
    await waitFor(() => expect(reservedLine()?.textContent).toBe(PERSONA_MESSAGES.wrongCode));
    expect(codeField().getAttribute('aria-invalid')).toBeNull();
    await waitFor(() => expect(announced()).toContain(PERSONA_MESSAGES.wrongCode));
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(worker.system.getSnapshot().session).toBeNull(); // the form's 401, not the session flow's
    expect(screen.getByRole('button', { name: PERSONA_COPY.signIn }).getAttribute('aria-disabled')).toBeNull();
  });

  it('says too many attempts on the reserved line (429)', async () => {
    await openApp('/sign-in', staging({ 'POST /auth/persona': () => apiError('RATE_LIMITED', 429) }));
    signInAs('Tech manager');
    await waitFor(() => expect(reservedLine()?.textContent).toBe(PERSONA_MESSAGES.tooMany));
  });

  it.each([
    ['a refusal (403 with its outcome)', () => apiError('FORBIDDEN', 403, { outcome: 'pre_joining' }), 'pre_joining'],
    ['QUOTA_EXHAUSTED', () => apiError('QUOTA_EXHAUSTED', 429), 'paused'],
    ['MAINTENANCE', () => apiError('MAINTENANCE', 503), 'locked'],
  ] as const)('shows the outcome page for %s (09 §4.1)', async (_, answer, reason) => {
    const assign = leaving();
    const { router } = await openApp('/sign-in', staging({ 'POST /auth/persona': answer }));
    signInAs('Tech manager');
    expect(await heading(OUTCOME_PAGES[reason].title)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/no-access');
    expect(router.state.location.search).toEqual({ reason });
    expect(assign).not.toHaveBeenCalled();
  });

  it("says sign-in didn't finish for a 403 with no outcome it knows", async () => {
    await openApp('/sign-in', staging({ 'POST /auth/persona': () => apiError('FORBIDDEN', 403, { outcome: 'elsewhere' }) }));
    signInAs('Tech manager');
    await waitFor(() => expect(reservedLine()?.textContent).toBe(PERSONA_MESSAGES.failed));
  });

  it('leaves a call with no answer to the notice bar, and the form as it was', async () => {
    const assign = leaving();
    await openApp('/sign-in', staging({ 'POST /auth/persona': () => Promise.reject(new TypeError('Failed to fetch')) }));
    signInAs('Tech manager');
    await waitFor(() => expect(document.querySelector('[data-component="notice"][data-kind="network"]')).not.toBeNull());
    expect(reservedLine()?.textContent).toBe('');
    expect(screen.getByRole('button', { name: PERSONA_COPY.signIn }).getAttribute('aria-disabled')).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });
});

describe('SCR-01 on staging, for people who use a keyboard or a screen reader', () => {
  it('has one h1 and one h2 over the picker, every control named, and the held button described by its visible reason', async () => {
    await openApp('/sign-in', staging());
    // the hero: the page's h1, then the picker's h2 (the overview's own sections follow it)
    const hero = screen.getByRole('region', { name: SIGN_IN_PAGE.title });
    const levels = [...hero.querySelectorAll('h1, h2, h3')].map((node) => Number(node.tagName.slice(1)));
    expect(levels).toEqual([1, 2]);
    const section = within(hero).getByRole('heading', { level: 2, name: PERSONA_COPY.heading }).closest('section') as HTMLElement;
    expect(section.getAttribute('aria-labelledby')).toBe(within(hero).getByRole('heading', { level: 2 }).id);
    // the picker and the code each have a visible label; the submit is a button of its own
    expect(within(section).getByLabelText(PERSONA_COPY.accessCode)).toBeTruthy();
    expect(within(section).getByText(PERSONA_COPY.persona)).toBeTruthy();
    expect(within(section).getByRole('button', { name: PERSONA_COPY.signIn })).toBeTruthy();
    const provider = screen.getByRole('button', { name: SIGN_IN_PAGE.action });
    expect(provider.getAttribute('aria-disabled')).toBe('true');
    expect(describedBy(provider)).toContain(PERSONA_COPY.googleHeld);
  });

  it('has one h1 and no other heading on the step-up page', async () => {
    await openApp('/sign-in/step-up?persona=tech_manager', staging());
    expect([...document.querySelectorAll('main h1, main h2, main h3')].map((node) => node.tagName)).toEqual(['H1']);
    expect(screen.getByLabelText(PERSONA_COPY.accessCode)).toBeTruthy();
  });
});

describe("the persona step-up form (08 §A4.1a, '/sign-in/step-up')", () => {
  it("names the session's persona, asks only for the code, and returns once it's confirmed", async () => {
    const assign = leaving();
    const worker = staging({ 'POST /auth/persona': () => noContent() });
    await openApp('/sign-in/step-up?persona=tech_manager&return=%2Fme', worker);
    const h1 = await heading(STEP_UP_TITLE);
    expect(h1.closest('[data-staging-only]')).not.toBeNull();
    expect(document.title).toBe(`${STEP_UP_TITLE} · PMS`);
    expect(screen.getByText(PERSONA_COPY.stepUpBody('Tech manager'))).toBeTruthy();
    expect(document.querySelector('[data-component="select"]')).toBeNull();
    fireEvent.change(codeField(), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: PERSONA_COPY.confirm }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/me'));
    expect(worker.requests.find((sent) => sent.url === '/auth/persona')?.body).toEqual({
      key: 'tech_manager',
      accessCode: CODE,
      mode: 'step_up',
      returnTo: '/me',
    });
  });

  it.each(['/sign-in/step-up', '/sign-in/step-up?persona=Not%20a%20key'])('shows "Page not found" for %s', async (path) => {
    await openApp(path, staging());
    expect(await heading('Page not found')).toBeTruthy();
    expect(document.title).toBe('Page not found · PMS');
  });
});
