// @vitest-environment happy-dom
// Goals, for people who use a keyboard or a screen reader: names that tell one row's button from another's, where focus goes
// when a control leaves the page, the heading outline, a table's caption, and a refusal shown beside the buttons that sent it.
import { WS_OKR_ENDPOINTS, type WsOkrKeyResult } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';
import { CONTEXT, detailOf, goal, installAreaHooks, KR, listOf, ME, openGoals, press, REPORT, withDetail } from './fixtures.ts';

installAreaHooks();

const SECOND_KR: WsOkrKeyResult = { ...KR, id: fakeId(41), title: 'Defects found in review' };
const summary = goal(1, { title: 'Ship the billing rewrite' });
const TWO_KEY_RESULTS = on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { keyResults: [KR, SECOND_KR] }));

/** The levels of the headings inside `root`, in reading order. */
const outline = (root: HTMLElement): number[] => [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) => Number(heading.tagName.slice(1)));
const skipsALevel = (levels: readonly number[]): boolean => levels.some((level, index) => index > 0 && level > (levels[index - 1] ?? 0) + 1);

describe('Goals: names', () => {
  it('names each key result’s Update button for its key result, so a list of them is not a row of the same words', async () => {
    const { worker } = withDetail(TWO_KEY_RESULTS);
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(SECOND_KR.title);
    expect(within(drawer).getByRole('button', { name: GOALS.kr.updateLabel(KR.title) })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: GOALS.kr.updateLabel(SECOND_KR.title) })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: GOALS.kr.update })).toBeNull();
  });

  it('gives the drawer’s header close and its footer Close different names', async () => {
    const { worker } = withDetail();
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    expect(within(drawer).getByRole('button', { name: GOALS.drawer.closeLabel })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: GOALS.close })).toBeTruthy();
  });

  it('shows the drawer’s top strip whole: owner, quarter, progress, status and the last update, in one group, none of them in a masked or clipped box', async () => {
    const { worker } = withDetail();
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    const strip = within(drawer).getByRole('group', { name: GOALS.drawer.summaryLabel });
    expect(strip.getAttribute('data-component')).toBe('drawer-summary');
    const labels = [...strip.querySelectorAll('dt')].map((term) => term.textContent);
    expect(labels).toEqual([GOALS.drawer.owner, GOALS.drawer.period, GOALS.drawer.progress, GOALS.drawer.status, GOALS.drawer.updated]);
    // the status chip and the date are plain content of their column: no title attribute standing in for text that is cut
    const values = [...strip.querySelectorAll('dd')];
    expect(values.length).toBeGreaterThanOrEqual(5);
    expect(values.every((value) => !value.hasAttribute('title'))).toBe(true);
    expect(strip.querySelector('[data-component="summary-row"]')).toBeNull();
  });

  it('names a comment’s Delete for its author, and "your comment" for the person’s own', async () => {
    const { worker } = withDetail({
      ...on(WS_OKR_ENDPOINTS['API-212'], () => ({
        items: [
          { id: fakeId(70), author: REPORT, body: 'Looks on track.', createdAt: '2026-12-02T05:30:00.000Z', canDelete: true },
          { id: fakeId(71), author: ME, body: 'Thanks.', createdAt: '2026-12-03T05:30:00.000Z', canDelete: true },
        ],
      })),
    });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await act(() => fireEvent.click(within(drawer).getByRole('tab', { name: GOALS.drawer.tabs.comments })));
    expect(await within(drawer).findByRole('button', { name: GOALS.comments.deleteLabel(REPORT.displayName) })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: GOALS.comments.deleteLabel(null) })).toBeTruthy();
    expect(within(drawer).getAllByRole('button', { name: /^Delete / })).toHaveLength(2);
  });
});

describe('Goals: structure for a screen reader', () => {
  it('has one h1 and an outline that never skips a level, on the list and in the open drawer', async () => {
    const { worker } = withDetail({ ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { keyResults: [] })) });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(GOALS.kr.empty.title);
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(skipsALevel(outline(drawer))).toBe(false);
    expect(outline(drawer)[0]).toBe(2); // the drawer's title is one level under the page's
  });

  it('draws the list as a table with a caption and header cells', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([goal(1, { title: 'Ship the billing rewrite' })])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker);
    const table = screen.getByRole('table', { name: GOALS.tableCaption.mine });
    expect(within(table).getAllByRole('columnheader').length).toBeGreaterThan(3);
    expect(skipsALevel(outline(screen.getByRole('main')))).toBe(false);
  });
});

describe('Goals: where focus goes', () => {
  it('returns to the Edit button when the edit form is cancelled', async () => {
    const { worker } = withDetail();
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(KR.title);
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.edit })));
    const form = await screen.findByRole('dialog', { name: GOALS.form.editTitle });
    await within(form).findByRole('textbox', { name: GOALS.form.titleField });
    await act(() => fireEvent.click(within(form).getByRole('button', { name: GOALS.cancel })));
    const back = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await waitFor(() => expect(document.activeElement).toBe(within(back).getByRole('button', { name: GOALS.actions.edit })));
  });

  it('moves to the next row’s Approve button when a goal is approved, never to the top of the page', async () => {
    const first = goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted' });
    const second = goal(8, { title: 'Mentor two engineers', owner: REPORT, state: 'draft', approvalState: 'submitted' });
    let approved = false;
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => (query?.view === 'approvals' ? listOf(approved ? [second] : [first, second], { previous: null }) : listOf([], { previous: null }))),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-205'], () => {
          approved = true;
          return { id: first.id };
        }),
      },
    );
    await openGoals(worker, '/goals?view=team');
    const section = screen.getByRole('region', { name: GOALS.approvals.title });
    expect(within(section).getAllByRole('button', { name: /^Approve goal: / })).toHaveLength(2);
    await act(() => fireEvent.click(within(section).getByRole('button', { name: GOALS.approvals.approveLabel('Reduce build time') })));
    await waitFor(() => expect(document.activeElement).toBe(within(section).getByRole('button', { name: GOALS.approvals.approveLabel('Mentor two engineers') })));
  });
});

describe('Goals: a refusal is shown where the person is looking', () => {
  it('says why a close was refused inside the confirmation, beside its buttons', async () => {
    const { worker } = withDetail({ ...on(WS_OKR_ENDPOINTS['API-206'], () => apiError('CONFLICT', 409)) });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(KR.title);
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.more })));
    await act(() => fireEvent.click(screen.getByRole('menuitem', { name: GOALS.actions.close })));
    const confirm = await screen.findByRole('alertdialog');
    await press(GOALS.confirm.close.confirm);
    expect(await within(confirm).findByText('A message.')).toBeTruthy();
  });

  it('does not carry a refused close over to the next confirmation', async () => {
    const { worker } = withDetail({ ...on(WS_OKR_ENDPOINTS['API-206'], () => apiError('CONFLICT', 409)) });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(KR.title);
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.more })));
    await act(() => fireEvent.click(screen.getByRole('menuitem', { name: GOALS.actions.close })));
    const first = await screen.findByRole('alertdialog');
    await press(GOALS.confirm.close.confirm);
    await within(first).findByText('A message.');
    await act(() => fireEvent.click(within(first).getByRole('button', { name: GOALS.confirm.keep })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.more })));
    await act(() => fireEvent.click(screen.getByRole('menuitem', { name: GOALS.actions.cancelGoal })));
    const second = await screen.findByRole('alertdialog');
    expect(within(second).queryByText('A message.')).toBeNull();
  });

  it('says why a comment could not be deleted, inside its confirmation', async () => {
    const { worker } = withDetail({
      ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [{ id: fakeId(70), author: REPORT, body: 'Looks on track.', createdAt: '2026-12-02T05:30:00.000Z', canDelete: true }] })),
      ...on(WS_OKR_ENDPOINTS['API-214'], () => apiError('CONFLICT', 409)),
    });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await act(() => fireEvent.click(within(drawer).getByRole('tab', { name: GOALS.drawer.tabs.comments })));
    const del = await within(drawer).findByRole('button', { name: GOALS.comments.deleteLabel(REPORT.displayName) });
    await act(() => fireEvent.click(del));
    const confirm = await screen.findByRole('alertdialog', { name: GOALS.confirm.deleteComment.title });
    await press(GOALS.confirm.deleteComment.confirm);
    expect(await within(confirm).findByText('A message.')).toBeTruthy();
  });
});
