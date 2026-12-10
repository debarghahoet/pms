// @vitest-environment happy-dom
// The admin's question settings on the fake Worker: who may open it, its headings, the limits the contract sets, saving
// and the view-only state.
import { WS_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { on, signedIn } from '../../../testing/fakeWorker.ts';
import { expectOneLineRows } from '../../../testing/oneLine.ts';
import { QUESTION_MAX, QUESTIONS_MAX } from '../common/limits.ts';
import { FEEDBACK } from '../copy.ts';
import { openFeedback, posts, press, QUESTIONS, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

const ADMIN = { capabilities: ['workspace.admin' as const] };
const settings = () => on(WS_FEEDBACK_ENDPOINTS['API-269'], () => ({ questions: QUESTIONS }));
const save = () => on(WS_FEEDBACK_ENDPOINTS['API-270'], ({ body }) => body);

describe('Feedback: the question settings', () => {
  it('tells anyone but an admin who can change the questions, without reading them', async () => {
    const worker = signedIn({}, settings());
    await openFeedback(worker, '/feedback/settings');
    expect(screen.getByRole('heading', { level: 2, name: FEEDBACK.settings.adminOnly.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: FEEDBACK.settings.save })).toBeNull();
    expect(worker.calls).not.toContain('GET /api/v1/feedback/settings');
  });

  it('lists the questions as compact rows in one card, with one h1 and the card as an h2', async () => {
    await openFeedback(signedIn(ADMIN, settings()), '/feedback/settings');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const table = screen.getByRole('table', { name: FEEDBACK.settings.card });
    expect(expectOneLineRows(table).length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('row')).toHaveLength(QUESTIONS.length + 1);
    expect(within(table).getByText(FEEDBACK.settings.kinds.rating)).toBeTruthy();
    const levels = screen.getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0), `heading ${String(index)}`).toBeLessThanOrEqual(1));
  });

  it('rewords a question in a dialog, refuses one longer than the contract allows, and saves from the page header', async () => {
    const worker = signedIn(ADMIN, { ...settings(), ...save() });
    await openFeedback(worker, '/feedback/settings');
    await act(() => fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${FEEDBACK.settings.actions}`) })[0] as HTMLElement));
    const edit = await screen.findByRole('menuitem', { name: FEEDBACK.settings.edit });
    await act(() => fireEvent.click(edit));
    const field = (await screen.findByRole('textbox', { name: FEEDBACK.settings.text })) as HTMLInputElement;
    await act(() => fireEvent.change(field, { target: { value: 'x'.repeat(QUESTION_MAX + 1) } }));
    await press(FEEDBACK.settings.done);
    expect((await screen.findAllByText(FEEDBACK.settings.textTooLong)).length).toBeGreaterThan(0);
    await act(() => fireEvent.change(field, { target: { value: 'Delivers on commitments.' } }));
    await press(FEEDBACK.settings.done);
    await press(FEEDBACK.settings.save);
    expect((await screen.findAllByText(FEEDBACK.settings.saved)).length).toBeGreaterThan(0);
    const [sent] = posts(worker, '/api/v1/feedback/settings');
    expect(sent?.body).toMatchObject({ questions: [{ id: 'delivers', text: 'Delivers on commitments.' }, { id: 'keep_doing' }, { id: 'do_differently' }] });
  });

  it('says the limit in words and ties it to the disabled Add button when the set is full', async () => {
    const full = Array.from({ length: QUESTIONS_MAX }, (_, index) => ({ id: `question_${String(index + 1)}`, kind: 'text' as const, text: `Question ${String(index + 1)}?`, required: false }));
    await openFeedback(signedIn(ADMIN, on(WS_FEEDBACK_ENDPOINTS['API-269'], () => ({ questions: full }))), '/feedback/settings');
    const add = screen.getByRole('button', { name: FEEDBACK.settings.add });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(add.getAttribute('aria-describedby') ?? '')?.textContent).toBe(FEEDBACK.settings.maxReached);
  });

  it('is read-only, with the reason once, while an admin views as someone', async () => {
    await openFeedback(
      signedIn({ ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } }, settings()),
      '/feedback/settings',
    );
    expect(screen.getAllByText(FEEDBACK.viewOnly)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: FEEDBACK.settings.save })).toBeNull();
  });
});
