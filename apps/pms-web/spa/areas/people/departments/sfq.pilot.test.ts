// @vitest-environment happy-dom
// The pilot's self feedback questions in the departments view (decision P10): the column, the company button and the drawer an admin edits them in.
// The fake Worker keeps the sets, so a write is read back as the server would give it. Synthetic names. The product is fixed before the app's modules run.
import { PILOT_KPI_ENDPOINTS, PILOT_SELF_FEEDBACK_ENDPOINTS, type PilotSfDepartmentSet, type PilotSfQuestion, type PilotSfQuestionSets } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { apiError, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { ADMIN, departmentsOf, OPS, open, posts, TECH, usePeopleTestSetup } from '../fixtures.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

usePeopleTestSetup();

const W = PEOPLE.departments.sfq;
const question = (n: number, text: string, position: number): PilotSfQuestion => ({ id: fakeId(600 + n), text, position, version: 1 });
const COMPANY = [question(1, 'What went well?', 1), question(2, 'What was hard?', 2), question(3, 'What do you want to get better at?', 3)];
const OWN = [question(11, 'What did you ship?', 1), question(12, 'Where did you get stuck?', 2)];

/** Technology uses the company's; Operations has two of its own. */
const setsOf = (): PilotSfQuestionSets => ({
  company: COMPANY,
  departments: [
    { department: TECH, own: false, questions: [] },
    { department: OPS, own: true, questions: OWN },
  ],
});
const ok = (id: string) => ({ id, version: 2 });
const workerOf = (sets: PilotSfQuestionSets = setsOf(), more: ReturnType<typeof on> = {}) =>
  signedIn(ADMIN, {
    ...departmentsOf(),
    ...on(PILOT_KPI_ENDPOINTS['API-378'], () => ({ items: [{ department: TECH, period: 'monthly' as const, checkin: 'monthly' as const }, { department: OPS, period: 'quarterly' as const, checkin: 'monthly' as const }] })),
    ...on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-386'], () => sets),
    ...more,
  });
const click = (element: HTMLElement) => act(() => fireEvent.click(element));
const type = (element: HTMLElement, value: string) => act(() => fireEvent.change(element, { target: { value } }));
const page = '/people?view=departments';

async function openDrawer(worker: ReturnType<typeof workerOf>, name: string | RegExp, title: string) {
  await open(page, worker, 'Technology');
  await click(await screen.findByRole('button', { name }));
  return screen.findByRole('dialog', { name: title });
}
const ops = () => W.title('Operations');

describe('the departments table: self feedback questions', () => {
  it('shows, for each department, the company questions or its own with a count, and a button for the company set in the header', async () => {
    await open(page, workerOf(), 'Technology');
    expect(await screen.findByRole('columnheader', { name: W.column })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${W.company}: ${W.openFor('Technology')}` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${W.own(2)}: ${W.openFor('Operations')}` })).toBeTruthy();
    expect(screen.getByRole('button', { name: W.companyButton })).toBeTruthy();
  });
});

describe('the self feedback questions drawer', () => {
  it("lists a department's own questions, numbered, each with a menu, and adds one at the end", async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-387'], () => ok(fakeId(699))));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    const items = within(drawer).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('What did you ship?'), expect.stringContaining('Where did you get stuck?')]);
    expect(within(drawer).getByText(W.number(2))).toBeTruthy();
    await click(within(drawer).getByRole('button', { name: W.add }));
    expect(within(drawer).getByText(W.empty)).toBeTruthy();
    await type(within(drawer).getByRole('textbox', { name: new RegExp(W.addLabel) }), ' What did users say? ');
    await click(within(drawer).getByRole('button', { name: W.add }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback/questions')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback/questions')[0]?.body).toEqual({ departmentId: OPS.id, text: 'What did users say?' });
  });

  it('edits, moves and deletes a question, each sent with the version it read', async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-388'], ({ params }) => ok(params.id)));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    const url = (q: PilotSfQuestion) => `/api/v1/pilot/self-feedback/questions/${q.id}/update`;
    const menu = async (n: number, text: string, item: string) => {
      await click(within(drawer).getByRole('button', { name: W.more(n, text) }));
      await click(await screen.findByRole('menuitem', { name: item }));
    };
    await menu(1, OWN[0]!.text, W.edit);
    const field = within(drawer).getByRole('textbox', { name: W.editLabel });
    await type(field, 'What did you ship this month?');
    await click(within(drawer).getByRole('button', { name: W.save }));
    await waitFor(() => expect(posts(worker, url(OWN[0]!))).toHaveLength(1));
    expect(posts(worker, url(OWN[0]!))[0]?.body).toEqual({ version: 1, text: 'What did you ship this month?' });
    await menu(2, OWN[1]!.text, W.moveUp);
    await waitFor(() => expect(posts(worker, url(OWN[1]!))).toHaveLength(1));
    expect(posts(worker, url(OWN[1]!))[0]?.body).toEqual({ version: 1, move: 'up' });
    await menu(2, OWN[1]!.text, W.remove);
    expect(posts(worker, url(OWN[1]!))).toHaveLength(1); // nothing is deleted until it is confirmed
    await click(within(await screen.findByRole('alertdialog', { name: W.removeTitle })).getByRole('button', { name: W.remove }));
    await waitFor(() => expect(posts(worker, url(OWN[1]!))).toHaveLength(2));
    expect(posts(worker, url(OWN[1]!))[1]?.body).toEqual({ version: 1, archived: true });
  });

  it("won't move the first one up or delete the only one, and says why", async () => {
    const sets = setsOf();
    sets.departments[1] = { department: OPS, own: true, questions: [OWN[0]!] };
    const drawer = await openDrawer(workerOf(sets), new RegExp(`^${W.own(1)}`), ops());
    await click(within(drawer).getByRole('button', { name: W.more(1, OWN[0]!.text) }));
    expect(screen.getByRole('menuitem', { name: new RegExp(W.remove) }).textContent).toContain(W.onlyOne);
    expect(screen.getByRole('menuitem', { name: new RegExp(W.moveUp) }).textContent).toContain(W.first);
  });

  it('holds ten questions and then offers no more room', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => question(20 + i, `Question ${i + 1}?`, i + 1));
    const sets: PilotSfQuestionSets = { company: COMPANY, departments: [{ department: TECH, own: false, questions: [] }, { department: OPS, own: true, questions: ten }] };
    const drawer = await openDrawer(workerOf(sets), new RegExp(`^${W.own(10)}`), ops());
    expect(within(drawer).getByText(W.full(10))).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: W.add })).toBeNull();
  });

  it("shows the company's questions read-only for a department that uses them, and makes its own as a copy when asked", async () => {
    const own: PilotSfDepartmentSet = { department: TECH, own: true, questions: COMPANY };
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], () => own));
    const drawer = await openDrawer(worker, new RegExp(`^${W.company}: ${W.openFor('Technology')}`), W.title('Technology'));
    expect(within(drawer).getByText(W.usesCompany)).toBeTruthy();
    expect(within(drawer).getAllByRole('listitem')).toHaveLength(3);
    expect(within(drawer).queryByRole('button', { name: new RegExp(W.add) })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: /^More for question/ })).toBeNull();
    await click(within(drawer).getByRole('radio', { name: W.choiceOwn }));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/departments/${TECH.id}/self-feedback-questions`)).toHaveLength(1));
    expect(posts(worker, `/api/v1/pilot/departments/${TECH.id}/self-feedback-questions`)[0]?.body).toEqual({ mode: 'own' });
  });

  it("asks before going back to the company's questions, and only then deletes the department's own", async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], () => ({ department: OPS, own: false, questions: [] })));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    await click(within(drawer).getByRole('radio', { name: W.choiceCompany }));
    const dialog = await screen.findByRole('alertdialog', { name: W.confirmTitle('Operations') });
    expect(posts(worker, `/api/v1/pilot/departments/${OPS.id}/self-feedback-questions`)).toHaveLength(0);
    await click(within(dialog).getByRole('button', { name: W.confirmKeep }));
    expect(posts(worker, `/api/v1/pilot/departments/${OPS.id}/self-feedback-questions`)).toHaveLength(0);
    await click(within(drawer).getByRole('radio', { name: W.choiceCompany }));
    await click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: W.confirmGo }));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/departments/${OPS.id}/self-feedback-questions`)).toHaveLength(1));
    expect(posts(worker, `/api/v1/pilot/departments/${OPS.id}/self-feedback-questions`)[0]?.body).toEqual({ mode: 'company' });
  });

  it("opens the company's set from the header button and adds to it with no department", async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-387'], () => ok(fakeId(698))));
    await open(page, worker, 'Technology');
    await click(screen.getByRole('button', { name: W.companyButton }));
    const drawer = await screen.findByRole('dialog', { name: W.companyTitle });
    expect(within(drawer).queryByRole('radio')).toBeNull();
    expect(within(drawer).getAllByRole('listitem')).toHaveLength(3);
    await type(within(drawer).getByRole('textbox', { name: new RegExp(W.addLabel) }), 'Anything else?');
    await click(within(drawer).getByRole('button', { name: W.add }));
    await waitFor(() => expect(posts(worker, '/api/v1/pilot/self-feedback/questions')).toHaveLength(1));
    expect(posts(worker, '/api/v1/pilot/self-feedback/questions')[0]?.body).toEqual({ departmentId: null, text: 'Anything else?' });
  });

  it('asks before deleting a question, and Keep deletes nothing', async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-388'], ({ params }) => ok(params.id)));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    await click(within(drawer).getByRole('button', { name: W.more(2, OWN[1]!.text) }));
    await click(await screen.findByRole('menuitem', { name: W.remove }));
    const dialog = await screen.findByRole('alertdialog', { name: W.removeTitle });
    expect(within(dialog).getByText(W.removeBody)).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/self-feedback/questions/${OWN[1]!.id}/update`)).toHaveLength(0);
    await click(within(dialog).getByRole('button', { name: W.removeKeep }));
    expect(posts(worker, `/api/v1/pilot/self-feedback/questions/${OWN[1]!.id}/update`)).toHaveLength(0);
  });

  it("says the company questions apply to every department that uses them, when deleting one of them", async () => {
    const worker = workerOf();
    await open(page, worker, 'Technology');
    await click(screen.getByRole('button', { name: W.companyButton }));
    const drawer = await screen.findByRole('dialog', { name: W.companyTitle });
    await click(within(drawer).getByRole('button', { name: W.more(1, COMPANY[0]!.text) }));
    await click(await screen.findByRole('menuitem', { name: W.remove }));
    expect(within(await screen.findByRole('alertdialog', { name: W.removeTitle })).getByText(W.removeBodyCompany)).toBeTruthy();
  });

  it("says a refused add in the drawer, in the screen's own words for a reason it knows", async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-387'], () => apiError('CONFLICT_STATE', 409, { reason: 'uses_company_questions' })));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    await type(within(drawer).getByRole('textbox', { name: new RegExp(W.addLabel) }), 'Anything else?');
    await click(within(drawer).getByRole('button', { name: W.add }));
    expect(await within(drawer).findByText(W.refusals.uses_company_questions!)).toBeTruthy();
  });

  it('says a refused delete inside the confirm, where it can be seen, and keeps it open', async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-388'], () => apiError('CONFLICT_STATE', 409, { reason: 'last_question' })));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    await click(within(drawer).getByRole('button', { name: W.more(1, OWN[0]!.text) }));
    await click(await screen.findByRole('menuitem', { name: W.remove }));
    const dialog = await screen.findByRole('alertdialog', { name: W.removeTitle });
    await click(within(dialog).getByRole('button', { name: W.remove }));
    expect(await within(dialog).findByText(W.refusals.last_question!)).toBeTruthy();
    expect(within(drawer).queryByText(W.refusals.last_question!)).toBeNull();
  });

  it('says a refused switch back to the company questions inside the confirm, whose button is the danger one', async () => {
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], () => apiError('FORBIDDEN', 403)));
    const drawer = await openDrawer(worker, new RegExp(`^${W.own(2)}`), ops());
    await click(within(drawer).getByRole('radio', { name: W.choiceCompany }));
    const dialog = await screen.findByRole('alertdialog', { name: W.confirmTitle('Operations') });
    const go = within(dialog).getByRole('button', { name: W.confirmGo });
    expect(go.getAttribute('data-variant')).toBe('danger');
    await click(go);
    expect(await within(dialog).findByText('A message.')).toBeTruthy();
    expect(within(drawer).queryByText('A message.')).toBeNull();
  });

  it('shows the choice going where it is going while the switch is on its way', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const worker = workerOf(setsOf(), on(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], async () => {
      await gate;
      return { department: TECH, own: true, questions: COMPANY } satisfies PilotSfDepartmentSet;
    }));
    const drawer = await openDrawer(worker, new RegExp(`^${W.company}: ${W.openFor('Technology')}`), W.title('Technology'));
    expect(within(drawer).getByText(W.choiceHelp)).toBeTruthy();
    await click(within(drawer).getByRole('radio', { name: W.choiceOwn }));
    expect(await within(drawer).findByText(W.switching)).toBeTruthy();
    expect((within(drawer).getByRole('radio', { name: W.choiceOwn }) as HTMLInputElement).checked).toBe(true);
    release();
    await waitFor(() => expect(within(drawer).queryByText(W.switching)).toBeNull());
  });

  it('keeps the company questions reachable with no departments at all', async () => {
    await open(page, workerOf(setsOf(), departmentsOf([])), PEOPLE.departments.empty);
    await click(screen.getByRole('button', { name: W.companyButton }));
    expect(await screen.findByRole('dialog', { name: W.companyTitle })).toBeTruthy();
  });
});
