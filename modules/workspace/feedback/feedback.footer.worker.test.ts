// What a request's drawer footer is made of (`footer` on every row of every list) is what the request's own read says (API-262), for every person
// and every request they can open: the drawer draws its footer from the row while it reads the request, so a row that said otherwise would draw a
// footer that changes when the request arrives. People are role labels.
import type { WsFeedbackDetail, WsFeedbackFooter, WsFeedbackOverview } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsContext } from '../core/index.ts';
import { addPerson, call, createTestOrg, type TestOrg, type TestPerson } from '../core/testkit.ts';
import { feedbackEndpoints as table } from './endpoints.ts';

let org: TestOrg;
let peers: TestPerson[];
const DUE = '2026-12-31';

type Input = { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
const run = async <T>(who: TestPerson, id: string, input: Input = {}): Promise<T> => call<T>(table, id, await org.ctx(who), input);
const runIn = <T>(ctx: WsContext, id: string, input: Input = {}): Promise<T> => call<T>(table, id, ctx, input);
const viewAs = async (target: TestPerson): Promise<WsContext> => ({
  ...(await org.ctx(target)),
  viewAs: { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z' as never, expiresAt: '2026-12-09T05:30:00.000Z' as never },
});
const answers = {
  answers: [...['delivers', 'collaborates', 'communicates', 'owns'].map((questionId) => ({ questionId, rating: 4, text: null })), { questionId: 'keep_doing', rating: null, text: 'Keeps shipping' }],
};
async function start(subject: TestPerson, by: TestPerson, reviewers: Array<[TestPerson, string]>): Promise<string> {
  return (await run<{ id: string }>(by, 'API-261', { body: { subjectId: subject.id, reviewers: reviewers.map(([p, relationship]) => ({ personId: p.id, relationship })), dueOn: DUE, anonymity: 'anonymous' } })).id;
}
const factsOf = (d: WsFeedbackDetail): WsFeedbackFooter => ({ kind: d.kind, state: d.state, view: d.view, canClose: d.canClose, canRelease: d.canRelease, mine: d.mine?.state ?? null });

beforeAll(async () => {
  org = await createTestOrg();
  peers = [];
  for (const label of ['Peer P1', 'Peer P2', 'Peer P3']) peers.push(await addPerson(label, { managerId: org.managerA.id, departmentId: org.departments.a }));
  // an open request with a reviewer who answered, one who declined, one pending, and the subject's own self assessment
  const open = await start(org.reportA1, org.managerA, [[peers[0]!, 'peer'], [peers[1]!, 'peer'], [peers[2]!, 'peer'], [org.managerA, 'manager'], [org.reportA1, 'self']]);
  await run(peers[0]!, 'API-264', { params: { id: open }, body: answers });
  await run(peers[1]!, 'API-265', { params: { id: open }, body: { reason: 'I have not worked with them' } });
  await run(org.reportA1, 'API-264', { params: { id: open }, body: answers });
  // one nobody has answered yet: it can be closed, not released
  await start(org.reportB1, org.managerB, [[peers[2]!, 'peer']]);
  // one closed after an answer, one released
  const closed = await start(org.reportA2, org.managerA, [[peers[0]!, 'peer'], [org.reportA2, 'self']]);
  await run(peers[0]!, 'API-264', { params: { id: closed }, body: answers });
  await run(org.managerA, 'API-266', { params: { id: closed } });
  const released = await start(org.reportA2, org.managerA, [[peers[0]!, 'peer'], [peers[1]!, 'peer'], [peers[2]!, 'peer']]);
  for (const peer of peers) await run(peer, 'API-264', { params: { id: released }, body: answers });
  await run(org.managerA, 'API-267', { params: { id: released } });
  // the admin as a subject (an admin is a manager and an admin of themselves, and the subject): a request by their own report's manager chain
  const aboutAdmin = await start(org.admin, org.admin, [[org.head, 'manager'], [peers[0]!, 'peer'], [org.admin, 'self']]);
  await run(org.head, 'API-264', { params: { id: aboutAdmin }, body: answers });
  // feedback given without being asked, shared and not, and an answer given on a request about someone else
  await run(peers[0]!, 'API-268', { body: { subjectId: org.reportA1.id, note: 'Thank you for the help', shareWithManager: true } });
  await run(peers[1]!, 'API-268', { body: { subjectId: org.reportA1.id, note: 'Kept the release calm', shareWithManager: false } });
  await run(org.reportB1, 'API-268', { body: { subjectId: org.reportA2.id, note: 'Clear handover', shareWithManager: true } });
});

// a fresh context for each call: a request has its own budget of reads
async function parity(ctxOf: () => Promise<WsContext>, label: string): Promise<number> {
  const overview = await runIn<WsFeedbackOverview>(await ctxOf(), 'API-260');
  const seen: Array<[string, string, WsFeedbackFooter]> = [
    ...overview.toGive.map((row): [string, string, WsFeedbackFooter] => [row.requestId, 'to give', row.footer]),
    ...overview.aboutMe.map((row): [string, string, WsFeedbackFooter] => [row.id, 'about me', row.footer]),
    ...overview.requested.map((row): [string, string, WsFeedbackFooter] => [row.id, 'requested', row.footer]),
    ...overview.given.map((row): [string, string, WsFeedbackFooter] => [row.id, 'given', row.footer]),
  ];
  for (const [id, list, footer] of seen) {
    const detail = await runIn<WsFeedbackDetail>(await ctxOf(), 'API-262', { params: { id } });
    expect(footer, `${label}: ${list} row ${detail.title} (${detail.kind}, ${detail.state})`).toEqual(factsOf(detail));
  }
  return seen.length;
}

describe('a list row\'s footer and the request\'s own read', () => {
  const who: Array<[string, () => TestPerson]> = [
    ['an admin', () => org.admin],
    ['a department head', () => org.head],
    ['the subject\'s manager', () => org.managerA],
    ['another team\'s manager', () => org.managerB],
    ['a subject', () => org.reportA1],
    ['another subject', () => org.reportA2],
    ['a reviewer who answered', () => peers[0]!],
    ['a reviewer who declined', () => peers[1]!],
    ['a reviewer still asked', () => peers[2]!],
    ['someone from another team', () => org.reportB1],
  ];
  for (const [name, pick] of who)
    it(`agree for every request ${name} can open`, async () => {
      expect(await parity(() => org.ctx(pick()), name)).toBeGreaterThanOrEqual(pick() === org.managerB || pick() === org.reportB1 ? 0 : 1);
    });

  it('agree while an admin views as a subject (read as the subject reads) and as a reviewer', async () => {
    expect(await parity(() => viewAs(org.reportA1), 'viewing as a subject')).toBeGreaterThan(0);
    expect(await parity(() => viewAs(peers[0]!), 'viewing as a reviewer')).toBeGreaterThan(0);
    expect(await parity(() => viewAs(org.reportA2), 'viewing as a released subject')).toBeGreaterThan(0);
  });

  it('offers the manager of an open request Close and Release, and a pending reviewer their place on it', async () => {
    const manager = await run<WsFeedbackOverview>(org.managerA, 'API-260');
    expect(manager.requested.some((row) => row.footer.canClose && row.footer.canRelease && row.footer.view === 'full')).toBe(true);
    const other = await run<WsFeedbackOverview>(org.managerB, 'API-260');
    expect(other.requested.some((row) => row.footer.canClose && !row.footer.canRelease)).toBe(true);
    const reviewer = await run<WsFeedbackOverview>(peers[2]!, 'API-260');
    expect(reviewer.toGive.some((row) => row.footer.mine === 'pending' && row.footer.state === 'open')).toBe(true);
  });
});
