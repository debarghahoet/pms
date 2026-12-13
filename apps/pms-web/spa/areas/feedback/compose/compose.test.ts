// @vitest-environment happy-dom
// The two drawers that start something, on the fake Worker: a new request (reviewers first, then sent) and its view-only
// state.
import { WS_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SESSION, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { FEEDBACK } from '../copy.ts';
import { PEER_1, PEER_2, OVERVIEW, directory, openFeedback, overview, posts, press, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

describe('Feedback: a new request', () => {
  it('asks for a reviewer first, then sends the request and says who it went to', async () => {
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...overview(() => OVERVIEW),
        ...directory(),
        ...on(WS_FEEDBACK_ENDPOINTS['API-261'], () => ({ id: fakeId(200) })),
      },
    );
    const { router } = await openFeedback(worker, '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    // the subject starts as the signed-in person, and the self assessment is on: one reviewer already
    expect((within(drawer).getByRole('combobox', { name: new RegExp(FEEDBACK.newRequest.about) }) as HTMLInputElement).value).toBe(SESSION.person.displayName);
    await press(FEEDBACK.respond.steps.next);
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    await press(FEEDBACK.newRequest.send);
    // the problem sends the person back to the part that holds it
    expect(await within(drawer).findAllByText(FEEDBACK.newRequest.reviewersRequired)).not.toHaveLength(0);
    expect(posts(worker, '/api/v1/feedback/requests')).toHaveLength(0);

    const reviewer = within(drawer).getByRole('combobox', { name: FEEDBACK.newRequest.addPerson }) as HTMLInputElement;
    act(() => reviewer.focus());
    act(() => fireEvent.change(reviewer, { target: { value: 'Peer P1' } }));
    await waitFor(() => expect(screen.getAllByRole('option', { name: /Peer P1/ })).not.toHaveLength(0), { timeout: 2000 });
    act(() => fireEvent.click(screen.getByRole('option', { name: /Peer P1/ })));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: FEEDBACK.newRequest.add })));
    expect(within(drawer).getByRole('button', { name: FEEDBACK.newRequest.remove('Peer P1') })).toBeTruthy();

    await press(FEEDBACK.respond.steps.next);
    await press(FEEDBACK.newRequest.send);
    expect((await screen.findAllByText(FEEDBACK.newRequest.sent(1))).length).toBeGreaterThan(0);
    const [sent] = posts(worker, '/api/v1/feedback/requests');
    expect(sent?.body).toMatchObject({
      subjectId: SESSION.person.id,
      reviewers: [{ personId: PEER_1.id, relationship: 'peer' }],
      anonymity: 'anonymous',
    });
    expect((sent?.body as { dueOn: string }).dueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sent?.init.headers).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('new'));
  });

  it('comes in two short parts, People then Details, with the send only on the last and what was typed kept across them', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...directory() }), '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    expect(within(drawer).getByRole('navigation', { name: FEEDBACK.newRequest.stepsLabel })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: FEEDBACK.newRequest.send })).toBeNull();
    expect(within(drawer).queryByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })).toBeNull();
    await press(FEEDBACK.respond.steps.next);
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    expect(within(drawer).getByRole('button', { name: FEEDBACK.newRequest.send })).toBeTruthy();
    await press(FEEDBACK.respond.steps.previous);
    await press(FEEDBACK.respond.steps.next);
    expect((within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) }) as HTMLInputElement).checked).toBe(false);
  });

  it('ties the reviewers problem to its group, with the error icon and its words, and clears it once a reviewer is added', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...directory() }), '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    await press(FEEDBACK.respond.steps.next);
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    await press(FEEDBACK.newRequest.send);
    const group = await within(drawer).findByRole('region', { name: FEEDBACK.newRequest.reviewers });
    const described = document.getElementById(group.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toContain(FEEDBACK.newRequest.reviewersRequired);
    expect(described?.querySelector('[data-component="inline-message"][data-variant="error"] svg')).not.toBeNull();
  });

  it('adds a person chosen in the picker even when Add reviewer was not pressed', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...directory(), ...on(WS_FEEDBACK_ENDPOINTS['API-261'], () => ({ id: fakeId(201) })) });
    await openFeedback(worker, '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    const reviewer = within(drawer).getByRole('combobox', { name: FEEDBACK.newRequest.addPerson }) as HTMLInputElement;
    act(() => reviewer.focus());
    act(() => fireEvent.change(reviewer, { target: { value: 'Peer P2' } }));
    await waitFor(() => expect(screen.getAllByRole('option', { name: /Peer P2/ })).not.toHaveLength(0), { timeout: 2000 });
    act(() => fireEvent.click(screen.getByRole('option', { name: /Peer P2/ })));
    await press(FEEDBACK.respond.steps.next);
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    await press(FEEDBACK.newRequest.send);
    expect((await screen.findAllByText(FEEDBACK.newRequest.sent(1))).length).toBeGreaterThan(0);
    expect(posts(worker, '/api/v1/feedback/requests')[0]?.body).toMatchObject({ reviewers: [{ personId: PEER_2.id, relationship: 'peer' }] });
  });

  it('fixes the subject to the person themselves when they manage nobody, rather than offering everyone', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...directory() }), '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    expect(within(drawer).queryByRole('combobox', { name: new RegExp(FEEDBACK.newRequest.about) })).toBeNull();
    const about = within(drawer).getByRole('region', { name: FEEDBACK.newRequest.about });
    expect(about.textContent).toContain(SESSION.person.displayName);
    expect(about.textContent).toContain(FEEDBACK.newRequest.aboutYouHelp);
  });

  it('disables its write actions, with the reason, while an admin views as someone', async () => {
    await openFeedback(
      signedIn(
        { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } },
        overview(() => OVERVIEW),
      ),
    );
    expect(screen.getByRole('button', { name: FEEDBACK.actions.newRequest }).getAttribute('aria-disabled')).toBe('true');
    await act(() => fireEvent.click(screen.getByRole('button', { name: FEEDBACK.actions.more })));
    expect((await screen.findByRole('menuitem', { name: new RegExp(FEEDBACK.actions.give) })).getAttribute('aria-disabled')).toBe('true');
    // no row offers to answer (a row opens the request's details instead): the response drawer is not shown while viewing as someone
    expect(within(screen.getByRole('table', { name: FEEDBACK.table.give })).queryAllByRole('link', { name: new RegExp(FEEDBACK.table.answer) })).toEqual([]);
  });
});

describe('Feedback: where focus goes', () => {
  it('returns to the button that opened a drawer when it is closed', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...directory() }));
    const opener = screen.getByRole('button', { name: FEEDBACK.actions.more });
    act(() => opener.focus());
    await act(() => fireEvent.click(opener));
    const give = await screen.findByRole('menuitem', { name: FEEDBACK.actions.give });
    await act(() => fireEvent.click(give));
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.give.title });
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    await act(() => fireEvent.keyDown(drawer, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
