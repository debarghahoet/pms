// @vitest-environment happy-dom
// The feedback page's lists on the fake Worker (docs/dev/workspace-ui.md): the figures, the tabs and their four lists with
// the tour landmarks, each tab's empty state, the skeleton in the page's own frame, and a failed read.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { openApp } from '../../../testing/app.ts';
import { apiError, signedIn } from '../../../testing/fakeWorker.ts';
import { expectOneLineRows } from '../../../testing/oneLine.ts';
import { FEEDBACK } from '../copy.ts';
import { EMPTY, OVERVIEW, REQ, overview, openFeedback, press, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

describe('Feedback: the data', () => {
  it('leads with the figures, then the tabs with their counts and the first list, with the tour landmarks', async () => {
    await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.title);
    expect(document.title).toBe('Feedback · PMS');
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')].map((tile) => tile.getAttribute('aria-labelledby'));
    expect(tiles).toHaveLength(4); // a manager sees the in-progress figure too
    expect(screen.getByText(FEEDBACK.tiles.dueSoon(0, 1))).toBeTruthy();
    // the figures only read: the tabs choose. A manager's last figure says how many answers are in, out of those asked
    expect(within(screen.getByRole('group', { name: FEEDBACK.tiles.label })).queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByRole('group', { name: FEEDBACK.tiles.requested }).textContent).toMatch(/of \d+/);

    const tabs = within(screen.getByRole('tablist', { name: FEEDBACK.tabs.label })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['To give', 'About me', 'Requested', 'Given']);
    const table = screen.getByRole('table', { name: FEEDBACK.table.give });
    expect(expectOneLineRows(table).length).toBeGreaterThan(0); // 44 high: a person is named on one line, the request's other facts are columns
    expect(within(table).getByText('Report A1')).toBeTruthy();
    expect(within(table).getByText(FEEDBACK.relationship.peer)).toBeTruthy();
    expect(within(table).getByText(FEEDBACK.status.reviewer.pending)).toBeTruthy();
    // the row is the target: it opens the response drawer, named for what it does and whom it is for, and no row repeats a labelled "Give feedback" button
    const row = within(table).getByRole('link', { name: FEEDBACK.table.answerFor(FEEDBACK.table.answer, 'Report A1') });
    expect(row.getAttribute('href')).toBe(`/feedback?tab=give&respond=${REQ.give}`);
    expect(within(table).queryAllByRole('button', { name: new RegExp(FEEDBACK.table.answer) })).toEqual([]);
    expect(within(table).getAllByRole('link')).toHaveLength(within(table).getAllByRole('row').length - 1); // one link a row: the row itself

    for (const landmark of ['feedback.primary', 'feedback.views', 'feedback.list']) expect(document.querySelector(`[data-tour="${landmark}"]`), landmark).not.toBeNull();
    expect(screen.getByRole('button', { name: FEEDBACK.actions.newRequest }).getAttribute('data-tour')).toBe('feedback.primary');
  });

  it('makes each tab a link to its own address, so a tab can be shared and Back returns to the one before', async () => {
    await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)));
    const hrefs = screen.getAllByRole('tab').map((tab) => tab.getAttribute('href'));
    expect(hrefs).toEqual(['/feedback?tab=give', '/feedback?tab=about', '/feedback?tab=requested', '/feedback?tab=given']);
    cleanup();
    await openFeedback(signedIn({}, overview(() => OVERVIEW)), '/feedback?tab=about');
    const table = await screen.findByRole('table', { name: FEEDBACK.table.about });
    expect(expectOneLineRows(table).length).toBeGreaterThan(0);
    expect(within(table).getByText(FEEDBACK.status.kind.given)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /About me/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the tab and the status filter in the address, and hides Requested from people who manage nobody', async () => {
    const { router } = await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)), '/feedback?tab=requested&status=released');
    const table = screen.getByRole('table', { name: FEEDBACK.table.requested });
    expect(expectOneLineRows(table)).toHaveLength(1);
    expect(within(table).getAllByRole('row')).toHaveLength(2); // the header and the one released request
    expect(within(table).getByText('Peer P1')).toBeTruthy();
    expect(router.state.location.search).toMatchObject({ tab: 'requested', status: 'released' });
    cleanup();
    await openFeedback(signedIn({}, overview(() => OVERVIEW)), '/feedback?tab=requested');
    expect(screen.queryByRole('tab', { name: /Requested/ })).toBeNull();
    expect(screen.getByRole('table', { name: FEEDBACK.table.give })).toBeTruthy(); // falls back to the first tab
  });
});

describe('Feedback: the empty state', () => {
  it('says so in one line on every tab and repeats no header action: Give feedback and New request are in the header', async () => {
    const worker = signedIn({ capabilities: ['workspace.manager'] }, overview(() => EMPTY));
    const { router } = await openFeedback(worker);
    expect(screen.getByText(FEEDBACK.empty.give.message)).toBeTruthy();
    expect(screen.getByText(FEEDBACK.tiles.overdueNone)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bof 0\b|\b0%/); // a figure over nothing is not a zero
    for (const landmark of ['feedback.primary', 'feedback.views', 'feedback.list']) expect(document.querySelector(`[data-tour="${landmark}"]`), landmark).not.toBeNull();
    for (const [tab, empty] of [['give', FEEDBACK.empty.give], ['about', FEEDBACK.empty.about], ['requested', FEEDBACK.empty.requested], ['given', FEEDBACK.empty.given]] as const) {
      await act(() => router.navigate({ to: '/feedback', search: { tab } }));
      const panel = await screen.findByRole('tabpanel');
      expect(within(panel).getByText(empty.message), tab).toBeTruthy();
      expect(within(panel).queryByRole('button', { name: /^(give feedback|new request|ask for feedback|start a request)$/i }), tab).toBeNull(); // the header has them
    }
  });

  it("holds one filled action in the header, New request, and Give feedback in the quiet More actions menu", async () => {
    const { router } = await openFeedback(signedIn({}, overview(() => EMPTY)));
    const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    expect(within(header).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([FEEDBACK.actions.more, FEEDBACK.actions.newRequest]);
    expect(within(header).queryByRole('button', { name: FEEDBACK.actions.give })).toBeNull();
    await act(() => fireEvent.click(within(header).getByRole('button', { name: FEEDBACK.actions.more })));
    const give = await screen.findByRole('menuitem', { name: FEEDBACK.actions.give });
    await act(() => fireEvent.click(give));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'feedback' }));
    expect(await screen.findByRole('dialog', { name: FEEDBACK.give.title })).toBeTruthy();
  });

  it('keeps the headings in order: the page is the only h1 and nothing skips a level to the empty state', async () => {
    await openFeedback(signedIn({}, overview(() => EMPTY)));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const levels = screen.getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0), `heading ${String(index)}`).toBeLessThanOrEqual(1));
  });
});

describe('Feedback: loading and errors', () => {
  it('shows its skeleton in the page’s own frame after 300 ms, then the lists', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, overview(() => ready.then(() => OVERVIEW)));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/feedback' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.title);
    expect(screen.getByRole('button', { name: FEEDBACK.actions.newRequest })).toBeTruthy(); // the header is the page's own
    expect(document.querySelectorAll('main [data-component="kpi-strip-item"]')).toHaveLength(3);
    expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(5);
    expect(screen.getByRole('table').querySelectorAll('tbody [data-component="skeleton-bar"]').length).toBeGreaterThan(5);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getAllByText('Report A1').length).toBeGreaterThan(0);
  });

  it.each(['give', 'about', 'requested', 'given'] as const)('draws the %s tab’s own columns while it loads, so the table does not change shape on arrival', async (tab) => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({ capabilities: ['workspace.manager'] }, overview(() => ready.then(() => OVERVIEW)));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/feedback', search: { tab } });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const headers = (): string[] => within(screen.getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent ?? '');
    const waiting = headers();
    const filter = screen.queryByRole('group', { name: FEEDBACK.filter.label });
    expect(filter !== null).toBe(tab === 'requested'); // the filter row is there before the data is
    act(() => answer());
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(headers()).toEqual(waiting);
    expect((screen.queryByRole('group', { name: FEEDBACK.filter.label }) !== null)).toBe(tab === 'requested');
  });

  it('names no control with a doubled word: the info icons the kit names "About <label>" never meet a label that begins with "About"', async () => {
    await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)), '/feedback?tab=about');
    const names = [...document.querySelectorAll('button, a, [role="button"]')].map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()).filter((name) => name !== '');
    expect(names).toContain(`About ${FEEDBACK.tiles.about}`);
    expect(names).toContain(`About ${FEEDBACK.card.about}`);
    for (const name of names) expect(name, name).not.toMatch(/\b(\w+) \1\b/i);
  });

  it('says it has nothing to show when the overview fails, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, overview(() => (up ? OVERVIEW : apiError('INTERNAL', 500))));
    await openFeedback(worker);
    expect(screen.getByText(FEEDBACK.failed)).toBeTruthy();
    up = true;
    await press(FEEDBACK.card.tryAgain);
    expect(await screen.findByRole('table', { name: FEEDBACK.table.give })).toBeTruthy();
  });
});
