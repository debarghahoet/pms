// The feedback module at handler level, on a migrations-only database (docs/dev/workspace.md): the whole flow from a
// request to the subject reading the released summary, and for each kind of private data the module holds (a request,
// its results, a reviewer's own answers, given feedback) a stranger who is refused. People are role labels.
import type { WsFeedbackDetail, WsFeedbackOverview, WsFeedbackResults, WsFeedbackWritten } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsContext } from '../core/index.ts';
import { addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson, TODAY } from '../core/testkit.ts';
import { feedbackEndpoints as table } from './endpoints.ts';

let org: TestOrg;
let peers: TestPerson[];
const DUE = '2026-12-31';

beforeAll(async () => {
  org = await createTestOrg();
  // peers of Report A1: three more people on Manager A's team, so a group of three can exist
  peers = [];
  for (const label of ['Peer P1', 'Peer P2', 'Peer P3', 'Peer P4']) peers.push(await addPerson(label, { managerId: org.managerA.id, departmentId: org.departments.a }));
});

const as = (who: TestPerson): Promise<WsContext> => org.ctx(who);
const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  call<T>(table, id, await as(who), input);
const viewAs = async (target: TestPerson): Promise<WsContext> => ({
  ...(await as(target)),
  viewAs: { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z' as never, expiresAt: '2026-12-09T05:30:00.000Z' as never },
});

const answers = (rating: number, keep: string, other: string | null = null) => ({
  answers: [
    ...['delivers', 'collaborates', 'communicates', 'owns'].map((questionId) => ({ questionId, rating, text: null })),
    { questionId: 'keep_doing', rating: null, text: keep },
    ...(other === null ? [] : [{ questionId: 'do_differently', rating: null, text: other }]),
  ],
});

async function start(subject: TestPerson, by: TestPerson, reviewers: Array<[TestPerson, string]>, anonymity: 'anonymous' | 'named' = 'anonymous'): Promise<string> {
  const made = await run<{ id: string }>(by, 'API-261', { body: { subjectId: subject.id, reviewers: reviewers.map(([p, relationship]) => ({ personId: p.id, relationship })), dueOn: DUE, anonymity } });
  return made.id;
}

describe('an empty database', () => {
  it('gives every list empty and a stranger nothing', async () => {
    const overview = await run<WsFeedbackOverview>(org.reportB1, 'API-260');
    expect(overview).toEqual({ toGive: [], aboutMe: [], requested: [], given: [] });
    expect((await run<WsFeedbackOverview>(org.admin, 'API-260')).requested).toEqual([]);
  });
});

describe('a request stored with no questions', () => {
  it('reads as a request with none, in its detail and its results, and never as a server error', async () => {
    const id = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer']]);
    await rows('UPDATE ws_feedback_request SET questions_json = \'[]\' WHERE id = ?1', id);
    const detail = await run<WsFeedbackDetail>(org.managerA, 'API-262', { params: { id } });
    expect(detail.questions).toEqual([]);
    const results = await run<WsFeedbackResults>(org.managerA, 'API-263', { params: { id } });
    expect(results.questions).toEqual([]);
    expect(results.ratings).toEqual([]);
    // its row in To give says none, as the detail does
    expect((await run<WsFeedbackOverview>(peers[0]!, 'API-260')).toGive).toMatchObject([{ requestId: id, questionCount: 0 }]);
    // leave the database as it was for the tests that count requests
    await rows('DELETE FROM ws_feedback_reviewer WHERE request_id = ?1', id);
    await rows('DELETE FROM ws_feedback_request WHERE id = ?1', id);
  });
});

describe('the question count on a To give row', () => {
  const set = (count: number) => JSON.stringify(Array.from({ length: count }, (_, n) => ({ id: `q${n}`, kind: 'text', text: `Question ${n}`, required: false })));
  const cleanUp = async (...ids: string[]): Promise<void> => {
    for (const id of ids) {
      await rows('DELETE FROM ws_feedback_reviewer WHERE request_id = ?1', id);
      await rows('DELETE FROM ws_feedback_request WHERE id = ?1', id);
    }
  };

  it('is the number of questions the detail lists, for a short set and a long one, read in the one list call', async () => {
    const short = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer']]);
    const long = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer']]);
    await rows('UPDATE ws_feedback_request SET questions_json = ?2 WHERE id = ?1', short, set(3));
    await rows('UPDATE ws_feedback_request SET questions_json = ?2 WHERE id = ?1', long, set(5));
    const toGive = (await run<WsFeedbackOverview>(peers[0]!, 'API-260')).toGive;
    for (const [id, count] of [[short, 3], [long, 5]] as const) {
      expect(toGive.find((row) => row.requestId === id)?.questionCount).toBe(count);
      expect((await run<WsFeedbackDetail>(peers[0]!, 'API-262', { params: { id } })).questions).toHaveLength(count);
    }
    await cleanUp(short, long);
  });

  it('counts a stored set that cannot be read as none, and the list still reads (its detail is what refuses it)', async () => {
    const bad = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer']]);
    const fine = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer']]);
    await rows('UPDATE ws_feedback_request SET questions_json = ?2 WHERE id = ?1', bad, '{"not":"a set"}');
    await rows('UPDATE ws_feedback_request SET questions_json = ?2 WHERE id = ?1', fine, set(2));
    const toGive = (await run<WsFeedbackOverview>(peers[0]!, 'API-260')).toGive;
    expect(toGive.find((row) => row.requestId === bad)?.questionCount).toBe(0);
    expect(toGive.find((row) => row.requestId === fine)?.questionCount).toBe(2);
    await cleanUp(bad, fine);
  });
});

describe('the main flow: a request, answers, close, release, and what the subject reads', () => {
  let id: string;
  it('a manager starts a request, copying the default questions, and reviewers see it under To give', async () => {
    id = await start(org.reportA1, org.managerA, [
      [org.reportA1, 'self'],
      [org.managerA, 'manager'],
      [peers[0]!, 'peer'],
      [peers[1]!, 'peer'],
      [peers[2]!, 'peer'],
      [peers[3]!, 'peer'],
    ]);
    const [stored] = await rows<{ questions_json: string; title: string; state: string }>('SELECT questions_json, title, state FROM ws_feedback_request WHERE id = ?1', id);
    expect(JSON.parse(stored!.questions_json)).toHaveLength(6);
    expect(stored).toMatchObject({ title: 'Feedback for Report A1', state: 'open' });
    const toGive = (await run<WsFeedbackOverview>(peers[0]!, 'API-260')).toGive;
    expect(toGive).toMatchObject([{ requestId: id, relationship: 'peer', state: 'pending', requestState: 'open', anonymity: 'anonymous', questionCount: 6 }]);
    expect(toGive[0]?.subject.displayName).toBe('Report A1');
    // the subject sees it under About me with no counts, and the manager under Requested with progress
    expect((await run<WsFeedbackOverview>(org.reportA1, 'API-260')).aboutMe).toMatchObject([{ id, kind: 'request', state: 'open' }]);
    expect((await run<WsFeedbackOverview>(org.managerA, 'API-260')).requested).toMatchObject([{ id, invited: 6, submitted: 0, declined: 0 }]);
    expect((await run<WsFeedbackOverview>(org.head, 'API-260')).requested).toHaveLength(1);
    expect((await run<WsFeedbackOverview>(org.admin, 'API-260')).requested).toHaveLength(1);
  });

  it('a reviewer answers, edits, and the answers are sealed', async () => {
    const first = await run<WsFeedbackWritten>(peers[0]!, 'API-264', { params: { id }, body: answers(3, 'Peer one keeps shipping') });
    expect(first.state).toBe('submitted');
    await run(peers[0]!, 'API-264', { params: { id }, body: answers(4, 'Peer one still keeps shipping', 'Plan earlier') });
    const [row] = await rows<{ answers_ct: string; state: string }>(`SELECT answers_ct, state FROM ws_feedback_reviewer WHERE request_id = ?1 AND reviewer_person_id = ?2`, id, peers[0]!.id);
    expect(row?.state).toBe('submitted');
    expect(row?.answers_ct.startsWith('v1.')).toBe(true);
    expect(row?.answers_ct).not.toContain('Peer one');
    const mine = (await run<WsFeedbackDetail>(peers[0]!, 'API-262', { params: { id } })).mine;
    expect(mine).toMatchObject({ state: 'submitted', relationship: 'peer', withheld: false });
    expect(mine?.answers.find((a) => a.questionId === 'keep_doing')?.text).toBe('Peer one still keeps shipping');

    await run(peers[1]!, 'API-264', { params: { id }, body: answers(5, 'Peer two is dependable') });
    await run(peers[2]!, 'API-264', { params: { id }, body: answers(4, 'Peer three helps others') });
    await run(org.managerA, 'API-264', { params: { id }, body: answers(2, 'Manager text only the manager row shows') });
    await run(org.reportA1, 'API-264', { params: { id }, body: answers(5, 'Self view of strengths') });
  });

  it('refuses answers that do not fit the questions, and a decline after submitting', async () => {
    await expect(run(peers[0]!, 'API-264', { params: { id }, body: { answers: [{ questionId: 'delivers', rating: 4, text: null }] } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(peers[0]!, 'API-264', { params: { id }, body: { answers: [...answers(3, 'x').answers, { questionId: 'nope', rating: 1, text: null }] } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(peers[0]!, 'API-265', { params: { id }, body: { reason: 'Changed my mind' } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('a reviewer declines with a reason; the manager sees it, the subject never does', async () => {
    const out = await run<WsFeedbackWritten>(peers[3]!, 'API-265', { params: { id }, body: { reason: 'I have not worked with them' } });
    expect(out.state).toBe('declined');
    const detail = await run<WsFeedbackDetail>(org.managerA, 'API-262', { params: { id } });
    expect(detail).toMatchObject({ view: 'full', canClose: true, canRelease: true, progress: { invited: 6, submitted: 5, declined: 1 } });
    expect(detail.reviewers.find((r) => r.person.displayName === 'Peer P4')).toMatchObject({ state: 'declined', declineReason: 'I have not worked with them' });
  });

  it('the subject reads nothing before release; the manager reads every response by name', async () => {
    await expect(run(org.reportA1, 'API-263', { params: { id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const subjectDetail = await run<WsFeedbackDetail>(org.reportA1, 'API-262', { params: { id } });
    expect(subjectDetail).toMatchObject({ view: 'none', isSubject: true, progress: null, reviewers: [], canClose: false });
    const full = await run<WsFeedbackResults>(org.managerA, 'API-263', { params: { id } });
    expect(full.view).toBe('full');
    expect(full.responses.map((r) => r.reviewer.displayName).sort()).toEqual(['Manager A', 'Peer P1', 'Peer P2', 'Peer P3', 'Peer P4', 'Report A1']);
    expect(full.responses.find((r) => r.reviewer.displayName === 'Peer P1')?.answers.find((a) => a.questionId === 'keep_doing')?.text).toBe('Peer one still keeps shipping');
    expect(full.withheldGroups).toEqual([]);
    for (const who of [org.head, org.admin]) expect((await run<WsFeedbackResults>(who, 'API-263', { params: { id } })).view).toBe('full');
  });

  it('only the manager chain or an admin may close or release; closing stops answers', async () => {
    await expect(run(org.reportA1, 'API-266', { params: { id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run(peers[0]!, 'API-267', { params: { id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run(org.reportB1, 'API-266', { params: { id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await run<WsFeedbackWritten>(org.managerA, 'API-266', { params: { id } })).state).toBe('closed');
    await expect(run(peers[0]!, 'API-264', { params: { id }, body: answers(1, 'Too late') })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(run(org.managerA, 'API-266', { params: { id } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('after release the subject reads figures by group and comments without names; a group under three is withheld', async () => {
    expect((await run<WsFeedbackWritten>(org.head, 'API-267', { params: { id } })).state).toBe('released');
    await expect(run(org.head, 'API-267', { params: { id } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    const summary = await run<WsFeedbackResults>(org.reportA1, 'API-263', { params: { id } });
    expect(summary).toMatchObject({ view: 'summary', anonymity: 'anonymous', withheldGroups: ['manager'], responses: [] });
    const delivers = summary.ratings.find((r) => r.questionId === 'delivers');
    expect(delivers?.groups).toEqual([
      { relationship: 'self', average: 5000, count: 1, withheld: false },
      { relationship: 'manager', average: null, count: null, withheld: true },
      { relationship: 'peer', average: 4333, count: 3, withheld: false },
    ]);
    // overall is the groups shown, other than self: the manager's rating cannot be got back by subtraction
    expect(delivers?.overall).toEqual({ average: 4333, count: 3 });
    const texts = summary.comments.map((c) => c.text);
    expect(texts).toContain('Peer two is dependable');
    expect(texts).not.toContain('Manager text only the manager row shows');
    expect(summary.comments.every((c) => c.author === null)).toBe(true);
    // nothing in the subject's answers names a reviewer or a decline
    const raw = JSON.stringify(summary) + JSON.stringify(await run(org.reportA1, 'API-262', { params: { id } }));
    for (const secret of ['Peer P1', 'Peer P4', 'I have not worked with them', peers[0]!.id, peers[3]!.id]) expect(raw).not.toContain(secret);
    expect((await run<WsFeedbackOverview>(org.reportA1, 'API-260')).aboutMe).toMatchObject([{ id, state: 'released' }]);
  });
});

describe('named requests and small groups', () => {
  it('a named request shows the subject who wrote what; two peers are withheld on an anonymous one', async () => {
    const named = await start(org.reportA2, org.reportA2, [[peers[0]!, 'peer'], [peers[1]!, 'peer']], 'named');
    await run(peers[0]!, 'API-264', { params: { id: named }, body: answers(4, 'Named note') });
    await expect(run(org.reportA2, 'API-267', { params: { id: named } })).rejects.toMatchObject({ code: 'FORBIDDEN' }); // the subject may not release
    await run(org.admin, 'API-267', { params: { id: named } });
    const seen = await run<WsFeedbackResults>(org.reportA2, 'API-263', { params: { id: named } });
    expect(seen.withheldGroups).toEqual([]);
    expect(seen.comments).toMatchObject([{ text: 'Named note', relationship: 'peer', author: { displayName: 'Peer P1' } }]);

    const anonymous = await start(org.reportA2, org.managerA, [[peers[0]!, 'peer'], [peers[1]!, 'peer']]);
    await run(peers[0]!, 'API-264', { params: { id: anonymous }, body: answers(4, 'Anonymous note') });
    await run(peers[1]!, 'API-264', { params: { id: anonymous }, body: answers(2, 'Another anonymous note') });
    await run(org.managerA, 'API-267', { params: { id: anonymous } });
    const hidden = await run<WsFeedbackResults>(org.reportA2, 'API-263', { params: { id: anonymous } });
    expect(hidden).toMatchObject({ withheldGroups: ['peer'], comments: [], ratings: expect.arrayContaining([{ questionId: 'delivers', overall: { average: null, count: 0 }, groups: [{ relationship: 'peer', average: null, count: null, withheld: true }] }]) });
  });

  it('an admin who is the subject gets the summary only, never the responses', async () => {
    const others = [await addPerson('Peer Q1'), await addPerson('Peer Q2'), await addPerson('Peer Q3')];
    const id = await start(org.admin, org.admin, others.map((who) => [who, 'peer'] as [TestPerson, string]));
    for (const who of others) await run(who, 'API-264', { params: { id }, body: answers(4, 'About the admin') });
    await run(org.admin, 'API-267', { params: { id } });
    const results = await run<WsFeedbackResults>(org.admin, 'API-263', { params: { id } });
    expect(results).toMatchObject({ view: 'summary', responses: [] });
    expect(await run<WsFeedbackDetail>(org.admin, 'API-262', { params: { id } })).toMatchObject({ view: 'summary', progress: null, reviewers: [] });
  });
});

describe('strangers are refused each kind of private data', () => {
  let id: string;
  beforeAll(async () => {
    id = await start(org.reportA2, org.managerA, [[peers[0]!, 'peer']]);
    await run(peers[0]!, 'API-264', { params: { id }, body: answers(3, 'Private reviewer text') });
  });

  it.each([
    ['Report B1', () => org.reportB1],
    ['Manager B', () => org.managerB],
  ])('%s gets NOT_FOUND on the request, its results, a response, a close and a release', async (_name, who) => {
    const stranger = who();
    const params = { id };
    await expect(run(stranger, 'API-262', { params })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-263', { params })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-264', { params, body: answers(3, 'Hello') })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-265', { params, body: { reason: 'No' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-266', { params })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-267', { params })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(run(stranger, 'API-262', { params: { id: '00000000-0000-4000-8000-000000000999' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await run(stranger, 'API-260')).toEqual({ toGive: [], aboutMe: [], requested: [], given: [] });
  });

  it('a stranger may not start a request about someone, and a reviewer may not read the others', async () => {
    await expect(run(org.reportB1, 'API-261', { body: { subjectId: org.reportA2.id, reviewers: [{ personId: org.managerB.id, relationship: 'peer' }], dueOn: DUE, anonymity: 'anonymous' } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const detail = await run<WsFeedbackDetail>(peers[0]!, 'API-262', { params: { id } });
    expect(detail).toMatchObject({ view: 'none', progress: null, reviewers: [] });
    await expect(run(peers[0]!, 'API-263', { params: { id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // another reviewer on the same request cannot be read through the reviewer's own answer either
    const other = await start(org.reportA2, org.managerA, [[peers[1]!, 'peer']]);
    await expect(run(peers[0]!, 'API-264', { params: { id: other }, body: answers(1, 'Not mine') })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await run<WsFeedbackDetail>(peers[1]!, 'API-262', { params: { id: other } })).mine?.answers).toEqual([]);
  });

  it('the subject is told FORBIDDEN, not NOT_FOUND, on what they may see but not do', async () => {
    await expect(run(org.reportA2, 'API-264', { params: { id }, body: answers(3, 'Hello') })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run(org.managerA, 'API-264', { params: { id }, body: answers(3, 'Hello') })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('feedback given without being asked', () => {
  let shared: string;
  let kept: string;
  it('is stored as a submitted, released, named request the subject reads at once', async () => {
    shared = (await run<{ id: string }>(peers[0]!, 'API-268', { body: { subjectId: org.reportA1.id, note: 'Great handling of the release.', shareWithManager: true } })).id;
    kept = (await run<{ id: string }>(peers[1]!, 'API-268', { body: { subjectId: org.reportA1.id, note: 'Private thanks.', shareWithManager: false } })).id;
    const [stored] = await rows<{ kind: string; state: string; anonymity: string; released_at: string; due_on: string | null }>('SELECT kind, state, anonymity, released_at, due_on FROM ws_feedback_request WHERE id = ?1', shared);
    expect(stored).toMatchObject({ kind: 'given', state: 'released', anonymity: 'named', due_on: null });
    const about = (await run<WsFeedbackOverview>(org.reportA1, 'API-260')).aboutMe.filter((entry) => entry.kind === 'given');
    expect(about.map((entry) => entry.requestedBy.displayName).sort()).toEqual(['Peer P1', 'Peer P2']);
    const results = await run<WsFeedbackResults>(org.reportA1, 'API-263', { params: { id: shared } });
    expect(results.comments).toMatchObject([{ text: 'Great handling of the release.', author: { displayName: 'Peer P1' }, relationship: 'peer' }]);
    // Given lists every feedback a person has submitted: this one given unasked, and the answers they sent on a request about someone else
    const given = (await run<WsFeedbackOverview>(peers[0]!, 'API-260')).given;
    expect(given.find((entry) => entry.id === shared)).toMatchObject({ sharedWithManager: true });
    expect(given.filter((entry) => entry.id !== shared).length).toBeGreaterThan(0);
    // a self assessment is not feedback given
    expect((await run<WsFeedbackOverview>(org.reportA1, 'API-260')).given).toEqual([]);
    expect((await run<WsFeedbackDetail>(peers[0]!, 'API-262', { params: { id: shared } })).mine?.answers[0]?.text).toBe('Great handling of the release.');
    await expect(run(peers[0]!, 'API-268', { body: { subjectId: peers[0]!.id, note: 'Me', shareWithManager: false } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('is read by the subject’s manager only when shared, and never by an admin, a stranger or another peer', async () => {
    expect((await run<WsFeedbackResults>(org.managerA, 'API-263', { params: { id: shared } })).responses).toMatchObject([{ reviewer: { displayName: 'Peer P1' } }]);
    expect((await run<WsFeedbackOverview>(org.managerA, 'API-260')).requested.filter((entry) => entry.kind === 'given').map((entry) => entry.id)).toEqual([shared]);
    for (const who of [org.managerA, org.head, org.admin, org.reportB1, org.managerB, peers[2]!]) {
      await expect(run(who, 'API-262', { params: { id: kept } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    for (const who of [org.admin, org.reportB1, org.managerB, peers[2]!]) {
      await expect(run(who, 'API-262', { params: { id: shared } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    // an admin may not read it, so their Requested list does not name it either: not its author, subject or time
    expect((await run<WsFeedbackOverview>(org.admin, 'API-260')).requested.filter((entry) => entry.kind === 'given')).toEqual([]);
    expect((await run<WsFeedbackOverview>(org.head, 'API-260')).requested.filter((entry) => entry.kind === 'given').map((entry) => entry.id)).toEqual([shared]);
  });

  it('cannot be closed or released again', async () => {
    await expect(run(org.managerA, 'API-266', { params: { id: shared } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run(peers[0]!, 'API-264', { params: { id: shared }, body: { answers: [{ questionId: 'note', rating: null, text: 'Edit' }] } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });
});

describe('while an admin views as a person', () => {
  it('never returns what that person wrote about others', async () => {
    const id = await start(org.reportA1, org.managerA, [[org.managerA, 'manager'], [peers[0]!, 'peer']]);
    await run(org.managerA, 'API-264', { params: { id }, body: answers(4, 'Manager viewed text') });
    await run(peers[0]!, 'API-264', { params: { id }, body: answers(4, 'Peer viewed text') });
    // as the peer: their own answers are held back, and so are the notes they gave
    const asPeer = await viewAs(peers[0]!);
    const mine = (await call<WsFeedbackDetail>(table, 'API-262', asPeer, { params: { id } })).mine;
    expect(mine).toMatchObject({ withheld: true, answers: [], declineReason: null });
    expect((await call<WsFeedbackOverview>(table, 'API-260', asPeer)).given).toEqual([]);
    // as the manager: the results show every response, but the viewed person's own answers are blank
    const asManager = await viewAs(org.managerA);
    const results = await call<WsFeedbackResults>(table, 'API-263', asManager, { params: { id } });
    const own = results.responses.find((r) => r.reviewer.displayName === 'Manager A');
    expect(own).toMatchObject({ answers: [], withheld: true });
    expect(JSON.stringify(results)).not.toContain('Manager viewed text');
    expect(results.responses.find((r) => r.reviewer.displayName === 'Peer P1')?.answers.length).toBeGreaterThan(0);
    // and the figures leave them out too: a group of one would otherwise be exactly their rating
    const delivers = results.ratings.find((r) => r.questionId === 'delivers');
    expect(delivers?.groups).toEqual([
      { relationship: 'manager', average: null, count: 0, withheld: false },
      { relationship: 'peer', average: 4000, count: 1, withheld: false },
    ]);
  });

  it('holds back a viewed person’s decline reason as well', async () => {
    const id = await start(org.reportA2, org.managerA, [[org.managerA, 'manager'], [peers[1]!, 'peer']]);
    await run(org.managerA, 'API-265', { params: { id }, body: { reason: 'Secret reason to decline' } });
    const asManager = await viewAs(org.managerA);
    const detail = await call<WsFeedbackDetail>(table, 'API-262', asManager, { params: { id } });
    const results = await call<WsFeedbackResults>(table, 'API-263', asManager, { params: { id } });
    expect(JSON.stringify([detail, results])).not.toContain('Secret reason to decline');
    // the viewed person is the reviewer, so the same request read by someone else still shows it
    expect((await run<WsFeedbackDetail>(org.head, 'API-262', { params: { id } })).reviewers.find((r) => r.person.displayName === 'Manager A')?.declineReason).toBe('Secret reason to decline');
  });

  it('never lets an admin unmask a request about themselves by viewing as their manager or another admin', async () => {
    const adminB = await addPerson('HR Admin B', { admin: true });
    const others = [await addPerson('Peer R1'), await addPerson('Peer R2'), await addPerson('Peer R3')];
    const id = await start(org.admin, org.admin, others.map((who) => [who, 'peer'] as [TestPerson, string]));
    for (const who of others) await run(who, 'API-264', { params: { id }, body: answers(2, `Said by ${who.id}`) });
    expect((await run<WsFeedbackResults>(adminB, 'API-263', { params: { id } })).view).toBe('full'); // adminB, as themselves, may
    const asAdminB = await viewAs(adminB); // org.admin is viewing as adminB
    expect(await call<WsFeedbackDetail>(table, 'API-262', asAdminB, { params: { id } })).toMatchObject({ view: 'none', isSubject: true, progress: null, reviewers: [], canClose: false, canRelease: false });
    await expect(call(table, 'API-263', asAdminB, { params: { id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await call<WsFeedbackOverview>(table, 'API-260', asAdminB)).requested.map((entry) => entry.id)).not.toContain(id);
    await run(adminB, 'API-267', { params: { id } });
    const released = await call<WsFeedbackResults>(table, 'API-263', asAdminB, { params: { id } });
    expect(released).toMatchObject({ view: 'summary', responses: [], withheldGroups: [] });
    expect(JSON.stringify(released)).not.toContain('Peer R1');
  });
});

describe('an admin who is the subject, viewing as one of their reviewers', () => {
  let adminB: TestPerson;
  let reviewers: TestPerson[];
  let id: string;
  beforeAll(async () => {
    adminB = await addPerson('HR Admin C', { admin: true });
    reviewers = [await addPerson('Peer S1'), await addPerson('Peer S2'), await addPerson('Peer S3'), await addPerson('Peer S4'), await addPerson('Peer S5')];
    id = await start(org.admin, adminB, reviewers.map((who) => [who, 'peer'] as [TestPerson, string]));
    // distinct ratings and words, so one reviewer's part of the summary can be told apart
    for (const [index, who] of reviewers.slice(0, 4).entries()) await run(who, 'API-264', { params: { id }, body: answers(index + 1, `Words of reviewer ${String(index + 1)}`) });
    await run(reviewers[4]!, 'API-265', { params: { id }, body: { reason: 'Declined by the fifth reviewer' } });
    await run(adminB, 'API-267', { params: { id } });
  });

  it('reads the same summary as the subject does, so the difference never gives one reviewer away', async () => {
    const own = await run<WsFeedbackResults>(org.admin, 'API-263', { params: { id } });
    expect(own.view).toBe('summary');
    for (const who of reviewers.slice(0, 4)) expect(await call<WsFeedbackResults>(table, 'API-263', await viewAs(who), { params: { id } })).toEqual(own);
  });

  it('does not learn that the viewed person was asked, or whether they answered or declined', async () => {
    for (const who of [reviewers[0]!, reviewers[4]!]) {
      const ctx = await viewAs(who);
      expect((await call<WsFeedbackOverview>(table, 'API-260', ctx)).toGive.map((row) => row.requestId)).not.toContain(id);
      const detail = await call<WsFeedbackDetail>(table, 'API-262', ctx, { params: { id } });
      expect(detail).toMatchObject({ isSubject: true, mine: null, reviewers: [], progress: null });
    }
    // the reviewer, as themselves, still sees it
    expect((await run<WsFeedbackOverview>(reviewers[4]!, 'API-260')).toGive.map((row) => row.requestId)).toContain(id);
  });
});

describe('starting a request, and the default questions', () => {
  it('checks the reviewers and the due date', async () => {
    const base = { subjectId: org.reportA1.id, dueOn: DUE, anonymity: 'anonymous' as const };
    const bad = (reviewers: unknown[], dueOn = DUE) => run(org.managerA, 'API-261', { body: { ...base, dueOn, reviewers } });
    await expect(bad([{ personId: peers[0]!.id, relationship: 'peer' }, { personId: peers[0]!.id, relationship: 'other' }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(bad([{ personId: peers[0]!.id, relationship: 'self' }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(bad([{ personId: org.reportA1.id, relationship: 'peer' }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(bad([{ personId: peers[0]!.id, relationship: 'peer' }], '2020-01-01')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(bad([{ personId: peers[0]!.id, relationship: 'peer' }], `${Number(TODAY.slice(0, 4)) + 3}-01-01`)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const gone = await addPerson('Peer Left', { status: 'exited' });
    await expect(bad([{ personId: gone.id, relationship: 'peer' }])).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(run(org.managerA, 'API-261', { body: { ...base, subjectId: '00000000-0000-4000-8000-000000000999', reviewers: [{ personId: peers[0]!.id, relationship: 'peer' }] } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('only an admin reads or changes the default set, and a change reaches new requests only', async () => {
    await expect(run(org.managerA, 'API-269')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run(org.managerA, 'API-270', { body: { questions: [{ id: 'one', kind: 'text', text: 'One?', required: true }] } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const before = await start(org.reportA1, org.reportA1, [[peers[0]!, 'peer']]);
    await expect(run(org.admin, 'API-270', { body: { questions: [{ id: 'one', kind: 'text', text: 'One?', required: true }, { id: 'one', kind: 'text', text: 'Dup?', required: false }] } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await run(org.admin, 'API-270', { body: { questions: [{ id: 'one', kind: 'rating', text: 'How was it?', required: true }] } });
    expect((await run<{ questions: unknown[] }>(org.admin, 'API-269')).questions).toHaveLength(1);
    const after = await start(org.reportA1, org.reportA1, [[peers[1]!, 'peer']]);
    expect((await run<WsFeedbackDetail>(org.reportA1, 'API-262', { params: { id: after } })).questions).toEqual([{ id: 'one', kind: 'rating', text: 'How was it?', required: true }]);
    expect((await run<WsFeedbackDetail>(org.reportA1, 'API-262', { params: { id: before } })).questions).toHaveLength(6);
  });
});
