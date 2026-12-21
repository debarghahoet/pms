// @vitest-environment happy-dom
// Self feedback on the fake Worker, in the pilot's app: the page (an open request, the list, the drawer of one, the form that answers or gives),
// the team tab, the banner on My KPIs and the section on a report's page (ask, withdraw, reply).
import { PILOT_SELF_FEEDBACK_ENDPOINTS, WS_ORG_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError, fakeId, on, ORG_ME, SESSION, signedIn } from '../../testing/fakeWorker.ts';
import { SELF_FEEDBACK as COPY } from './copy.ts';
import { ANSWER_INPUTS, QUESTIONS as mineQuestions, ANSWER_TEXTS, ANSWERS, kpiAnswers, mineAnswer, OPEN, openPilot, personAnswer, posts, REPLY, REPORT, submitted, useSelfFeedbackTestSetup } from './fixtures.ts';

useSelfFeedbackTestSetup();

const click = (element: HTMLElement) => act(() => fireEvent.click(element));
const type = (element: HTMLElement, value: string) => act(() => fireEvent.change(element, { target: { value } }));
const manager = { capabilities: ['workspace.manager' as const] };

describe('Self feedback: the page', () => {
  it('leads with the open request, its asker and note, and an Answer button, and has no Give button beside it', async () => {
    const worker = signedIn({}, { ...mineAnswer({ open: OPEN, items: [submitted(1)] }) });
    await openPilot(worker, '/self-feedback');
    expect(screen.getByRole('heading', { level: 1, name: 'Self feedback' })).toBeTruthy();
    expect(screen.getByText(COPY.purpose)).toBeTruthy();
    expect(screen.getByRole('heading', { name: COPY.open.heading('Tech Manager A') })).toBeTruthy();
    expect(screen.getByText('Quarter end: how is it going?')).toBeTruthy();
    expect(screen.getByRole('button', { name: COPY.actions.answer })).toBeTruthy();
    expect(screen.queryByRole('button', { name: COPY.actions.give })).toBeNull();
  });

  it('offers Give self feedback when nothing is open, lists the past ones newest first with who asked and whether they have a reply, and no level, and links each row to its drawer', async () => {
    const older = submitted(1, { submittedAt: '2026-11-03T05:30:00.000Z' });
    const newer = submitted(2, { submittedAt: '2026-12-03T05:30:00.000Z', reply: REPLY });
    const worker = signedIn({}, { ...mineAnswer({ items: [newer, older] }) });
    await openPilot(worker, '/self-feedback');
    expect(screen.getByRole('button', { name: COPY.actions.give })).toBeTruthy();
    const table = screen.getByRole('table', { name: COPY.list.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText(COPY.list.replied)).toBeTruthy();
    expect(within(rows[1]!).getByText(COPY.list.notReplied)).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: /rating|view/i })).toBeNull();
    expect(within(table).queryByText(/^[0-9]$/)).toBeNull();
    expect(within(rows[0]!).getByRole('link').getAttribute('href')).toBe(`/self-feedback?feedback=${newer.id}`);
  });

  it('shows an empty state, with the Give button in the header as the one thing to do, when there is none yet', async () => {
    await openPilot(signedIn({}, { ...mineAnswer() }), '/self-feedback');
    expect(screen.getByText(COPY.list.empty)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: COPY.actions.give })).toHaveLength(1); // the header's, not repeated in the card
  });

  it('opens one in a drawer from its address: the answers, who asked and the reply, and no level', async () => {
    const item = submitted(1, { reply: REPLY });
    await openPilot(signedIn({}, { ...mineAnswer({ items: [item] }) }), `/self-feedback?feedback=${item.id}`);
    const drawer = await screen.findByRole('dialog', { name: COPY.detail.title('2026-12-03T05:30:00.000Z') });
    for (const text of [...ANSWER_TEXTS, ...ANSWERS.map((a) => a.question), 'Tech Manager A', 'Before our next one to one.', REPLY.comment]) expect(within(drawer).getByText(text)).toBeTruthy();
    expect(within(drawer).getByText(COPY.detail.replyFrom('Tech Manager A', REPLY.at))).toBeTruthy();
    expect(drawer.textContent).not.toMatch(/rated yourself|rating/i);
  });

  it('says so in the drawer when the address names something that is not there', async () => {
    await openPilot(signedIn({}, { ...mineAnswer() }), '/self-feedback?feedback=nothing');
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(COPY.detail.missing)).toBeTruthy();
  });

  it('shows the page failing to load as a message with a way to try again', async () => {
    await openPilot(signedIn({}, { ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-380'], () => apiError('INTERNAL', 500)) }), '/self-feedback');
    expect(await screen.findByText(COPY.failed)).toBeTruthy();
  });
});

describe('Self feedback: the form', () => {
  it('answers the open request: every field is checked first, then one POST carries the request and the answers, with no level', async () => {
    const worker = signedIn({}, { ...mineAnswer({ open: OPEN }), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'], () => ({ id: OPEN.id, version: 2 })) });
    await openPilot(worker, '/self-feedback');
    await click(screen.getByRole('button', { name: COPY.actions.answer }));
    const drawer = await screen.findByRole('dialog', { name: COPY.form.answerTitle });
    expect(within(drawer).getByText(COPY.form.answerDescription('Tech Manager A', OPEN.requestedAt!))).toBeTruthy();
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    expect(within(drawer).getAllByText(COPY.form.required)).toHaveLength(3);
    expect(within(drawer).queryAllByRole('radio')).toEqual([]);
    expect(posts(worker, '/api/v1/pilot/self-feedback')).toHaveLength(0);
    const boxes = within(drawer).getAllByRole('textbox');
    await type(boxes[0]!, ` ${ANSWER_TEXTS[0]} `);
    await type(boxes[1]!, ANSWER_TEXTS[1]!);
    await type(boxes[2]!, 'x'.repeat(2001));
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    expect(within(drawer).getByText(COPY.form.tooLong)).toBeTruthy();
    await type(boxes[2]!, ANSWER_TEXTS[2]!);
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback')[0]?.body).toEqual({ requestId: OPEN.id, answers: ANSWER_INPUTS });
    expect((await screen.findAllByText(COPY.form.sent)).length).toBeGreaterThan(0);
  });

  it('gives self feedback with no request when nothing is open, from the header button', async () => {
    const worker = signedIn({}, { ...mineAnswer(), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'], () => ({ id: OPEN.id, version: 1 })) });
    await openPilot(worker, '/self-feedback');
    await click(screen.getByRole('button', { name: COPY.actions.give }));
    const drawer = await screen.findByRole('dialog', { name: COPY.form.giveTitle });
    const boxes = within(drawer).getAllByRole('textbox');
    await type(boxes[0]!, ANSWER_TEXTS[0]!);
    await type(boxes[1]!, ANSWER_TEXTS[1]!);
    await type(boxes[2]!, ANSWER_TEXTS[2]!);
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback')[0]?.body).toEqual({ answers: ANSWER_INPUTS });
  });

  it('keeps what was typed and says so beside the button when the request was withdrawn meanwhile', async () => {
    const worker = signedIn({}, { ...mineAnswer({ open: OPEN }), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'], () => apiError('CONFLICT_STATE', 409, { reason: 'request_closed' })) });
    await openPilot(worker, '/self-feedback?form=answer');
    const drawer = await screen.findByRole('dialog', { name: COPY.form.answerTitle });
    const boxes = within(drawer).getAllByRole('textbox');
    for (const [index, value] of ANSWER_TEXTS.entries()) await type(boxes[index]!, value);
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    expect(await within(drawer).findByText(COPY.form.closed)).toBeTruthy();
    expect((within(drawer).getAllByRole('textbox')[0] as HTMLTextAreaElement).value).toBe(ANSWER_TEXTS[0]!);
  });
});

describe('Self feedback: the questions an admin sets', () => {
  const FOUR = ['What did you ship?', 'Where did you get stuck?', 'What did you learn?', 'What is next?'].map((text, i) => ({ id: fakeId(400 + i), text }));

  it('renders the questions from the data, in order, and sends their ids with the answers', async () => {
    const worker = signedIn({}, { ...mineAnswer({ questions: FOUR }), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'], () => ({ id: OPEN.id, version: 1 })) });
    await openPilot(worker, '/self-feedback');
    await click(screen.getByRole('button', { name: COPY.actions.give }));
    const drawer = await screen.findByRole('dialog', { name: COPY.form.giveTitle });
    const boxes = within(drawer).getAllByRole('textbox');
    expect(boxes).toHaveLength(4);
    expect(within(drawer).getAllByText(/^(What|Where)/).map((e) => e.textContent)).toEqual(FOUR.map((q) => q.text));
    for (const [index, box] of boxes.entries()) await type(box, `Answer ${index + 1}`);
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback')[0]?.body).toEqual({ answers: FOUR.map((q, i) => ({ questionId: q.id, answer: `Answer ${i + 1}` })) });
  });

  /** A 409 on the first send, then the questions `after`; the person has typed an answer to each of the first three. */
  async function sendIntoChange(after: readonly { id: string; text: string }[]) {
    let fresh = false;
    const worker = signedIn(
      {},
      {
        ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-380'], () => ({ open: null, items: [], questions: fresh ? after : mineQuestions })),
        ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'], () => {
          fresh = true;
          return apiError('CONFLICT_STATE', 409, { reason: 'questions_changed' });
        }),
      },
    );
    await openPilot(worker, '/self-feedback?form=give');
    const drawer = await screen.findByRole('dialog', { name: COPY.form.giveTitle });
    for (const [index, box] of within(drawer).getAllByRole('textbox').entries()) await type(box, `Answer ${index + 1}`);
    await click(within(drawer).getByRole('button', { name: COPY.form.send }));
    expect(await within(drawer).findByText(COPY.form.questionsChanged)).toBeTruthy();
    await waitFor(() => expect(within(drawer).getAllByRole('textbox')).toHaveLength(after.length));
    return { drawer, values: () => within(drawer).getAllByRole('textbox').map((box) => (box as HTMLTextAreaElement).value) };
  }

  it('says the questions changed on a 409, reads the questions again, and leaves new questions empty', async () => {
    const { drawer, values } = await sendIntoChange(FOUR);
    expect(within(drawer).getByText(FOUR[3]!.text)).toBeTruthy();
    expect(values()).toEqual(['', '', '', '']);
  });

  it('carries what was typed over to the questions that read the same, when the changed set has new ids (an admin switched to own questions)', async () => {
    const copied = [...mineQuestions.map((q, i) => ({ id: fakeId(500 + i), text: q.text })), { id: fakeId(510), text: 'What did you ship?' }];
    const { values } = await sendIntoChange(copied);
    expect(values()).toEqual(['Answer 1', 'Answer 2', 'Answer 3', '']);
  });

  it('shows an answer under the question as it was asked, not under the question as it reads now', async () => {
    const item = submitted(1, { answers: [{ questionId: FOUR[0]!.id, question: 'What did you ship last quarter?', answer: 'The importer.' }] });
    await openPilot(signedIn({}, { ...mineAnswer({ items: [item], questions: FOUR }) }), `/self-feedback?feedback=${item.id}`);
    const drawer = await screen.findByRole('dialog', { name: COPY.detail.title('2026-12-03T05:30:00.000Z') });
    expect(within(drawer).getByText('What did you ship last quarter?')).toBeTruthy();
    expect(within(drawer).getByText('The importer.')).toBeTruthy();
    expect(within(drawer).queryByText(FOUR[0]!.text)).toBeNull();
  });
});

describe('Self feedback: From my team', () => {
  const second = { ...REPORT, id: fakeId(9), displayName: 'Tech Engineer B' };
  const team = { ...ORG_ME, isManager: true, directReports: [REPORT, second] };

  it('is not offered to someone with no reports, and the address for it shows their own list', async () => {
    await openPilot(signedIn({}, { ...mineAnswer() }), '/self-feedback?tab=team');
    expect(screen.queryByRole('tab', { name: COPY.tabs.team })).toBeNull();
    expect(screen.getByText(COPY.list.empty)).toBeTruthy();
  });

  it('lists each direct report with their latest self feedback, its date, whether it has a reply, and any open request', async () => {
    const worker = signedIn(manager, {
      ...mineAnswer(),
      ...on(WS_ORG_ENDPOINTS['API-340'], () => team),
      ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-382'], ({ params }) => ({
        person: params.personId === REPORT.id ? REPORT : second,
        open: params.personId === REPORT.id ? null : { ...OPEN, id: fakeId(300) },
        items: params.personId === REPORT.id ? [submitted(1)] : [],
        canAsk: false,
        canReply: true,
      })),
    });
    const app = await openPilot(worker, '/self-feedback?tab=team');
    expect(screen.getByText(COPY.purposeTeam)).toBeTruthy();
    const table = await screen.findByRole('table', { name: COPY.team.caption });
    const a = await within(table).findByRole('row', { name: /Tech Engineer A/ });
    expect(await within(a).findByText(COPY.team.notReplied)).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: /their view|rating/i })).toBeNull();
    expect(within(a).getByText(COPY.team.notReplied)).toBeTruthy();
    const b = within(table).getByRole('row', { name: /Tech Engineer B/ });
    expect(await within(b).findByText(COPY.team.none)).toBeTruthy();
    expect(within(b).getByText(COPY.team.askedOn(OPEN.requestedAt!))).toBeTruthy();
    expect(within(a).getByRole('link').getAttribute('href')).toBe(`/team/${REPORT.id}`);
    expect(app.router.state.location.search).toMatchObject({ tab: 'team' });
  });
});

describe('Self feedback: the banner on My KPIs', () => {
  it('says who asked, with a link that opens the answer form, when a request is open', async () => {
    await openPilot(signedIn({}, { ...kpiAnswers(), ...mineAnswer({ open: OPEN }) }), '/kpis');
    expect(await screen.findByText(COPY.banner.asked('Tech Manager A'))).toBeTruthy();
    expect(screen.getByRole('link', { name: COPY.banner.answer }).getAttribute('href')).toBe('/self-feedback?form=answer');
  });

  it('is nothing, and takes no space, when none is open', async () => {
    const worker = signedIn({}, { ...kpiAnswers(), ...mineAnswer() });
    await openPilot(worker, '/kpis');
    await waitFor(() => expect(worker.calls).toContain('GET /api/v1/pilot/self-feedback/mine'));
    expect(screen.queryByText(/asked for your self feedback/)).toBeNull();
    expect(screen.queryByRole('link', { name: COPY.banner.answer })).toBeNull();
  });
});

describe("Self feedback: a report's page", () => {
  const page = `/team/${REPORT.id}`;

  it('lets the direct manager ask with an optional note, and sends the note with the person', async () => {
    const worker = signedIn(manager, { ...kpiAnswers(), ...personAnswer({}), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-383'], () => ({ id: OPEN.id, version: 1 })) });
    await openPilot(worker, page);
    await click(await screen.findByRole('button', { name: COPY.section.ask }));
    const drawer = await screen.findByRole('dialog', { name: COPY.ask.title });
    await type(within(drawer).getByRole('textbox'), '  How is the quarter going?  ');
    await click(within(drawer).getByRole('button', { name: COPY.ask.send }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback/requests')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback/requests')[0]?.body).toEqual({ personId: REPORT.id, note: 'How is the quarter going?' });
  });

  it('says a request is open already when the API answers 409', async () => {
    const worker = signedIn(manager, { ...kpiAnswers(), ...personAnswer({}), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-383'], () => apiError('CONFLICT_STATE', 409, { reason: 'request_open' })) });
    await openPilot(worker, page);
    await click(await screen.findByRole('button', { name: COPY.section.ask }));
    const drawer = await screen.findByRole('dialog', { name: COPY.ask.title });
    await click(within(drawer).getByRole('button', { name: COPY.ask.send }));
    expect(await within(drawer).findByText(COPY.ask.open)).toBeTruthy();
  });

  it('shows an open request with Withdraw instead of Ask, and withdraws it', async () => {
    const asker = { id: SESSION.person.id, displayName: SESSION.person.displayName };
    const worker = signedIn(manager, {
      ...kpiAnswers(),
      ...personAnswer({ open: { ...OPEN, requestedBy: asker }, canAsk: false }),
      ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-384'], ({ params }) => ({ id: params.id, version: 2 })),
    });
    await openPilot(worker, page);
    expect(await screen.findByText(COPY.section.openNote('Quarter end: how is it going?'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: COPY.section.ask })).toBeNull();
    await click(screen.getByRole('button', { name: COPY.section.withdraw }));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/self-feedback/requests/${OPEN.id}/withdraw`)).toHaveLength(1));
  });

  it('lists the latest submissions with Reply, and Edit reply once replied, each opening the reply form with the saved text', async () => {
    const fresh = submitted(1, { submittedAt: '2026-12-05T05:30:00.000Z' });
    const done = submitted(2, { reply: REPLY });
    const worker = signedIn(manager, { ...kpiAnswers(), ...personAnswer({ items: [fresh, done], canAsk: false }), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-385'], ({ params }) => ({ id: params.id, version: 3 })) });
    await openPilot(worker, page);
    await screen.findByRole('button', { name: COPY.section.reply });
    expect(screen.getByText(REPLY.comment)).toBeTruthy();
    await click(screen.getByRole('button', { name: COPY.section.editReply }));
    const edit = await screen.findByRole('dialog', { name: COPY.replyForm.editTitle });
    expect((within(edit).getByRole('textbox') as HTMLTextAreaElement).value).toBe(REPLY.comment);
    await type(within(edit).getByRole('textbox'), 'Alert ownership is yours.');
    await click(within(edit).getByRole('button', { name: COPY.replyForm.saveEdit }));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/self-feedback/${done.id}/reply`)).toHaveLength(1));
    expect(posts(worker, `/api/v1/pilot/self-feedback/${done.id}/reply`)[0]?.body).toEqual({ comment: 'Alert ownership is yours.' });
  });

  it('checks the reply before sending it', async () => {
    const fresh = submitted(1);
    const worker = signedIn(manager, { ...kpiAnswers(), ...personAnswer({ items: [fresh], canAsk: false }) });
    await openPilot(worker, page);
    await click(await screen.findByRole('button', { name: COPY.section.reply }));
    const drawer = await screen.findByRole('dialog', { name: COPY.replyForm.title });
    await click(within(drawer).getByRole('button', { name: COPY.replyForm.save }));
    expect(within(drawer).getByText(COPY.replyForm.required)).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/self-feedback/${fresh.id}/reply`)).toHaveLength(0);
  });

  it('is read-only for someone who may see but not reply: no Ask, no Reply', async () => {
    const worker = signedIn(manager, { ...kpiAnswers(), ...personAnswer({ items: [submitted(1)], canAsk: false, canReply: false }) });
    await openPilot(worker, page);
    expect(await screen.findByText(ANSWER_TEXTS[0]!)).toBeTruthy();
    for (const name of [COPY.section.ask, COPY.section.reply, COPY.section.editReply, COPY.section.withdraw]) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('shows no section at all when the person is not theirs to see', async () => {
    const worker = signedIn(manager, { ...kpiAnswers(), ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-382'], () => apiError('NOT_FOUND', 404)) });
    await openPilot(worker, page);
    await waitFor(() => expect(worker.calls.some((call) => call.includes('/self-feedback'))).toBe(true));
    expect(screen.queryByRole('heading', { name: COPY.section.title })).toBeNull();
  });
});
