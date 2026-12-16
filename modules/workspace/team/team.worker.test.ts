// My team (API-360, API-361) at handler level, on a database as production starts (migrations only) with the test organisation and
// rows written the way the other modules write them. Every person is synthetic. Sealed columns hold a marker, and no answer may ever
// carry it. The figures are checked against Home's, read as each person themself: the same number on both screens.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsHome, WsTeam, WsTeamPerson } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson } from '../core/testkit.ts';
import { homeEndpoints } from '../home/endpoints.ts';
import { teamEndpoints } from './endpoints.ts';

let org: TestOrg;
const SECRET = 'SECRET-MARKER';
const CREATED = '2026-08-20T04:00:00.000Z';
const run = (sql: string, ...binds: unknown[]) => env.DB.prepare(sql).bind(...binds).run();

async function objective(owner: TestPerson, o: { title: string; state?: string; status?: string; approval?: string; from?: string; to?: string; weight?: number; created?: string }): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_objective (id, level, owner_person_id, title, period_key, period_from, period_to, state, status, weight, approval_state,
       created_by_person_id, created_at, updated_at) VALUES (?1, 'individual', ?2, ?3, '2026-Q4', ?4, ?5, ?6, ?7, ?8, ?9, ?2, ?10, ?10)`,
    id, owner.id, o.title, o.from ?? '2026-10-01', o.to ?? '2026-12-31', o.state ?? 'active', o.status ?? 'on_track', o.weight ?? 0, o.approval ?? 'not_required', o.created ?? '2026-10-05T04:00:00.000Z',
  );
  return id;
}

async function keyResult(objectiveId: string, owner: TestPerson, k: { title: string; current: number; created?: string }): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_key_result (id, objective_id, title, metric, start_value, target_value, current_value, weight, owner_person_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, 'number', 0, 100000, ?4, 1000, ?5, ?6, ?6)`,
    id, objectiveId, k.title, k.current, owner.id, k.created ?? '2026-10-05T04:00:00.000Z',
  );
  return id;
}

const update = (krId: string, author: TestPerson, value: number, at: string) =>
  run(`INSERT INTO ws_kr_update (id, key_result_id, value, status, note, author_person_id, created_at) VALUES (?1, ?2, ?3, 'on_track', ?4, ?5, ?6)`, uuid(), krId, value, SECRET, author.id, at);

async function target(subject: TestPerson, setBy: TestPerson, t: { name: string; from: string; to: string; state?: string; label?: string }): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to, target_value, set_by_person_id, state, created_at, updated_at)
     VALUES (?1, ?2, ?3, 'number', 'higher', 'sum', 'weekly', ?4, ?5, ?6, 100000, ?7, ?8, ?9, ?9)`,
    id, subject.id, t.name, t.label ?? 'Q4', t.from, t.to, setBy.id, t.state ?? 'active', CREATED,
  );
  return id;
}

const entry = (targetId: string, by: TestPerson, on: string, value: number) =>
  run(`INSERT INTO ws_target_entry (id, target_id, entry_on, value, note, entered_by_person_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`, uuid(), targetId, on, value, SECRET, by.id, CREATED);

async function meeting(organizer: TestPerson, participant: TestPerson, on: string, state = 'scheduled'): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_meeting (id, organizer_person_id, participant_person_id, scheduled_on, state, completed_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`,
    id, organizer.id, participant.id, on, state, state === 'completed' ? `${on}T08:00:00.000Z` : null, CREATED,
  );
  return id;
}

const item = (meetingId: string, owner: TestPerson, due: string) =>
  run(
    `INSERT INTO ws_meeting_item (id, meeting_id, kind, text_ct, author_person_id, owner_person_id, due_on, created_at, updated_at) VALUES (?1, ?2, 'action_item', ?3, ?4, ?4, ?5, ?6, ?6)`,
    uuid(), meetingId, `v1.${SECRET}`, owner.id, due, CREATED,
  );

const note = (meetingId: string, author: TestPerson, visibility: string) =>
  run(`INSERT INTO ws_meeting_note (id, meeting_id, author_person_id, visibility, body_ct, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`, uuid(), meetingId, author.id, visibility, `v1.${SECRET}`, CREATED);

const SHARED_MARKER = JSON.stringify([{ id: 'shared_with_manager', kind: 'text', text: 'Shared', required: false }]);

/** A request about `subject`, made by `by`: the answer of its one reviewer is sealed. */
async function request(subject: TestPerson, by: TestPerson, r: { title: string; kind?: 'request' | 'given'; state?: string; releasedAt?: string; createdAt?: string; shared?: boolean }): Promise<string> {
  const id = uuid();
  const at = r.createdAt ?? '2026-11-20T04:00:00.000Z';
  await run(
    `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, anonymity, state, released_at, released_by_person_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`,
    id, subject.id, by.id, r.kind ?? 'request', r.title, r.shared === true ? SHARED_MARKER : '[]', r.kind === 'given' ? 'named' : 'anonymous', r.state ?? 'open', r.releasedAt ?? null, r.releasedAt === undefined ? null : by.id, at,
  );
  await run(
    `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at) VALUES (?1, ?2, ?3, 'peer', 'submitted', ?4, ?5, ?5, ?5)`,
    uuid(), id, by.id, `v1.${SECRET}`, at,
  );
  return id;
}

const SCALE = JSON.stringify([
  { key: 'exceeds', label: 'Exceeds expectations', description: '', band: 'high', expectedShare: 25 },
  { key: 'meets', label: 'Meets expectations', description: '', band: 'medium', expectedShare: 50 },
  { key: 'below', label: 'Below expectations', description: '', band: 'low', expectedShare: 25 },
]);

async function cycle(name: string, state: string, from: string, to: string): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_review_cycle (id, name, period_from, period_to, self_due_on, manager_due_on, grade_scale_json, questions_json, state, created_by_person_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, '2026-12-15', '2026-12-22', ?5, '[]', ?6, ?7, ?8, ?8)`,
    id, name, from, to, SCALE, state, org.admin.id, CREATED,
  );
  return id;
}

async function review(cycleId: string, subject: TestPerson, manager: TestPerson, r: { selfAt?: string; managerAt?: string; grade?: string; publishedAt?: string } = {}): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_review (id, cycle_id, subject_person_id, manager_person_id, self_submitted_at, manager_submitted_at, final_grade, published_at, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`,
    id, cycleId, subject.id, manager.id, r.selfAt ?? null, r.managerAt ?? null, r.grade ?? null, r.publishedAt ?? null, CREATED,
  );
  return id;
}

const home = async (person: TestPerson, query: Record<string, string> = {}) => call<WsHome>(homeEndpoints, 'API-330', await org.ctx(person), { query });
const team = async (person: TestPerson, query: Record<string, string> = {}) => call<WsTeam>(teamEndpoints, 'API-360', await org.ctx(person), { query });
const personPage = async (viewer: TestPerson, subject: TestPerson | string, query: Record<string, string> = {}) =>
  call<WsTeamPerson>(teamEndpoints, 'API-361', await org.ctx(viewer), { params: { id: typeof subject === 'string' ? subject : subject.id }, query });

let ids: { g1: string; g2: string; t1: string; mWithA1: string; mA1A2: string };

beforeAll(async () => {
  org = await createTestOrg();
  const { managerA, reportA1, reportA2, managerB, reportB1, head } = org;

  // Report A1: one goal that began before the quarter (60 now, 20 when the last quarter ended) and one at risk whose key result has not
  // been updated for weeks
  const g1 = await objective(reportA1, { title: 'Grow renewals', from: '2026-07-01', weight: 60, created: CREATED });
  const kr1 = await keyResult(g1, reportA1, { title: 'Renewal rate', current: 60000, created: CREATED });
  await update(kr1, reportA1, 20000, '2026-09-15T04:00:00.000Z');
  await update(kr1, reportA1, 60000, '2026-12-03T04:00:00.000Z');
  const g2 = await objective(reportA1, { title: 'Cut onboarding time', status: 'at_risk', weight: 40 });
  const kr2 = await keyResult(g2, reportA1, { title: 'Days to first value', current: 10000 });
  await update(kr2, reportA1, 10000, '2026-11-01T04:00:00.000Z');
  // A2: one goal, off track, with a closed one from the last quarter
  const g3 = await objective(reportA2, { title: 'Ship the billing fix', status: 'off_track' });
  await keyResult(g3, reportA2, { title: 'Defects closed', current: 40000 });
  const g4 = await objective(reportA2, { title: 'Last quarter goal', state: 'closed', status: 'at_risk', from: '2026-07-01', to: '2026-09-30', created: CREATED });
  const kr4 = await keyResult(g4, reportA2, { title: 'Done', current: 100000, created: CREATED });
  await update(kr4, reportA2, 100000, '2026-09-20T04:00:00.000Z');
  // Manager A has a goal of their own (the head sees it in their team), and B1 one nobody in department A may see
  const g5 = await objective(managerA, { title: 'Hire two engineers' });
  await keyResult(g5, managerA, { title: 'Offers accepted', current: 50000 });
  await objective(reportB1, { title: 'Hidden B1 goal' });

  // targets: A1 is behind pace on one, and had one last quarter
  const t1 = await target(reportA1, managerA, { name: 'Calls made', from: '2026-10-01', to: '2026-12-31' });
  await entry(t1, reportA1, '2026-11-01', 30000);
  const old = await target(reportA1, managerA, { name: 'Calls made (Q3)', from: '2026-07-01', to: '2026-09-30', state: 'archived', label: 'Q3' });
  await entry(old, reportA1, '2026-08-01', 70000);
  const t2 = await target(reportA2, managerA, { name: 'Tickets closed', from: '2026-10-01', to: '2026-12-31' });
  await entry(t2, reportA2, '2026-12-01', 90000);

  // one-on-ones: A1 and Manager A meet tomorrow (with an overdue action item and both kinds of note), met on 15 Nov, and last quarter;
  // A1 and A2 also met once (which Manager A took no part in)
  const mWithA1 = await meeting(managerA, reportA1, '2026-12-10');
  await item(mWithA1, reportA1, '2026-12-08');
  await note(mWithA1, managerA, 'private');
  await note(mWithA1, reportA1, 'shared');
  await meeting(managerA, reportA1, '2026-11-15', 'completed');
  await meeting(managerA, reportA1, '2026-09-10', 'completed');
  // and one booked for next quarter, which belongs to that quarter's page and not to this one's
  await meeting(managerA, reportA1, '2027-01-12');
  const mA1A2 = await meeting(reportA1, reportA2, '2026-11-25', 'completed');
  await meeting(head, managerA, '2026-11-02', 'completed');

  // 360: a request about A1, released this quarter; A1 gave A2 feedback unasked twice this quarter (one shared with the manager chain);
  // a request about Manager A (the viewer) that must never be counted for them; and one A1 asked for about A2
  await request(reportA1, managerA, { title: 'About A1', state: 'released', releasedAt: '2026-12-01T04:00:00.000Z' });
  await request(reportA2, reportA1, { title: 'Given unasked', kind: 'given', state: 'released', releasedAt: '2026-11-20T04:00:00.000Z' });
  await request(reportA2, reportA1, { title: 'Given and shared', kind: 'given', state: 'released', releasedAt: '2026-11-21T04:00:00.000Z', shared: true });
  await request(managerA, reportA1, { title: 'About the manager', state: 'released', releasedAt: '2026-12-02T04:00:00.000Z' });
  await request(reportA2, reportA1, { title: 'Peer view', state: 'open', createdAt: '2026-12-02T04:00:00.000Z' });

  // reviews: the running cycle is at the manager step, A1 waiting for Manager A, A2 done; an older published cycle with a grade for A1
  const old1 = await cycle('First half review', 'closed', '2026-01-01', '2026-06-30');
  await review(old1, reportA1, managerA, { selfAt: CREATED, managerAt: CREATED, grade: 'exceeds', publishedAt: CREATED });
  const c = await cycle('Second half review', 'manager_review', '2026-07-01', '2026-12-31');
  await review(c, reportA1, managerA, { selfAt: CREATED });
  await review(c, reportA2, managerA, { selfAt: CREATED, managerAt: CREATED });
  await review(c, managerA, head, { selfAt: CREATED });
  await review(c, reportB1, managerB);

  ids = { g1, g2, t1, mWithA1, mA1A2 };
});

describe('one person: the same numbers as their own Home', () => {
  it.each(['reportA1', 'reportA2'] as const)('%s: goals, targets, one-on-ones and feedback match Home, with the same changes', async (key) => {
    const subject = org[key];
    const h = await home(subject);
    const p = await personPage(org.managerA, subject);
    expect(p.goals).toMatchObject({ total: h.goals.total, onTrack: h.goals.onTrack, atRisk: h.goals.atRisk, offTrack: h.goals.offTrack, closed: h.goals.closed, averageProgress: h.goals.averageProgress, previousTotal: h.goals.previousTotal, progressChange: h.goals.progressChange });
    expect(p.targets).toMatchObject({ total: h.targets.total, averageAchievement: h.targets.averageAchievement, previousTotal: h.targets.previousTotal, achievementChange: h.targets.achievementChange });
    expect(p.oneOnOnes).toMatchObject({ held: h.oneOnOnes.held, previousHeld: h.oneOnOnes.previousHeld, openActions: h.oneOnOnes.openActions, overdueActions: h.oneOnOnes.overdueActions });
    // feedback: where nothing is kept from the viewer the counts are Home's (see the next test for what is)
    if (key === 'reportA1') {
      expect(p.feedback.received).toBe(h.feedback.received);
      expect(p.feedback.previousReceived).toBe(h.feedback.previousReceived);
    } else {
      expect(p.feedback.requested).toBe(h.feedback.requested);
    }
    expect(p.targets.items.map((t) => [t.id, t.achievement, t.pace])).toEqual(h.targets.top.map((t) => [t.id, t.achievement, t.pace]));
    // and the team's row for them is the same figure
    const row = (await team(org.managerA)).people.find((m) => m.person.id === subject.id);
    expect(row).toMatchObject({ goals: h.goals.total, goalProgress: h.goals.averageProgress, targets: h.targets.total, targetAchievement: h.targets.averageAchievement, oneOnOnesHeld: h.oneOnOnes.held });
  });

  it('reads the known figures of Report A1: 35% against 20% when the last quarter ended, a target 30% of the way, and the stale goal', async () => {
    const p = await personPage(org.managerA, org.reportA1);
    expect(p.person).toMatchObject({ displayName: 'Report A1' });
    expect(p.direct).toBe(true);
    expect(p.joinedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(p.goals).toMatchObject({ total: 2, onTrack: 1, atRisk: 1, averageProgress: 35, progressChange: 15, previousTotal: 1 });
    expect(p.goals.items.map((g) => [g.title, g.progress, g.status])).toEqual([
      ['Cut onboarding time', 10, 'at_risk'],
      ['Grow renewals', 60, 'on_track'],
    ]);
    expect(p.targets).toMatchObject({ total: 1, averageAchievement: 30, previousTotal: 1 });
    expect(p.targets.items[0]).toMatchObject({ id: ids.t1, metricName: 'Calls made', achievement: 30, pace: 'behind' });
    // the goal at risk and the target behind pace the page shows are attention too
    expect(p.attention).toEqual({ checkinsOverdue: 0, goalsNotUpdated: 1, reviewsWaiting: 1, actionsOverdue: 1, goalsAtRisk: 1, targetsBehind: 1 });
  });

  it('lists only the signed-in person\'s own one-on-ones with them, and counts the rest', async () => {
    const p = await personPage(org.managerA, org.reportA1);
    // held this quarter: the 15 Nov one with Manager A and the 25 Nov one with Report A2; only the first is Manager A's to list, and the
    // quarter's page lists no meeting of another quarter (the one in September, the one booked for January)
    expect(p.oneOnOnes.held).toBe(2);
    expect(p.oneOnOnes.lastOn).toBe('2026-11-25');
    expect(p.oneOnOnes.meetings.map((m) => [m.id === ids.mWithA1, m.scheduledOn, m.state])).toEqual([
      [true, '2026-12-10', 'scheduled'],
      [false, '2026-11-15', 'completed'],
    ]);
    expect(p.oneOnOnes.meetings.map((m) => m.id)).not.toContain(ids.mA1A2);
    // the head is no party to any of them: they get the counts and the last date, and no list
    const asHead = await personPage(org.head, org.reportA1);
    expect(asHead.oneOnOnes.held).toBe(2);
    expect(asHead.oneOnOnes.meetings).toEqual([]);
  });

  it('shows the running review\'s stage and only published grades, as tier chips', async () => {
    const p = await personPage(org.managerA, org.reportA1);
    expect(p.review).toEqual({ cycleName: 'Second half review', stage: 'awaiting_manager' });
    // the grade of the first half belongs to the quarters it covers, not to this one
    expect(p.grades).toEqual([]);
    const a2 = await personPage(org.managerA, org.reportA2);
    expect(a2.review?.stage).toBe('in_calibration');
    expect(a2.grades).toEqual([]);
  });

  it('counts feedback the viewer may open: given unasked only when shared, and never what is about the viewer', async () => {
    const p = await personPage(org.managerA, org.reportA1);
    expect(p.feedback).toEqual({ requested: 1, received: 1, previousReceived: 0, given: 1 });
    // Home counts all of it for them: the request about Manager A they made, and both pieces of feedback given unasked that A2 received
    const homeA1 = await home(org.reportA1);
    expect(homeA1.feedback.requested).toBe(2);
    expect(homeA1.feedback.given).toBe(2);
    expect((await home(org.reportA2)).feedback.received).toBe(2);
    expect((await personPage(org.managerA, org.reportA2)).feedback.received).toBe(1);
    const asHead = await personPage(org.head, org.reportA1);
    // the head is no one's manager of A2 as a direct line, but is above them: the shared one is theirs to count as well
    expect(asHead.feedback.given).toBe(1);
    // a request about Manager A is kept from Manager A: their own row carries none of it
    const self = await team(org.managerA);
    expect(self.people.every((m) => m.person.id !== org.managerA.id)).toBe(true);
    const aboutHead = (await team(org.head)).people.find((m) => m.person.id === org.managerA.id);
    expect(aboutHead?.feedbackReceived).toBe(1);
  });

  it('answers a quarter that has not begun as an empty quarter, and reads an earlier one with the chart ending where it ended', async () => {
    const later = await personPage(org.managerA, org.reportA1, { period: '2027-Q1' });
    expect(later.period.key).toBe('2027-Q1');
    expect(later.goals).toMatchObject({ total: 0, averageProgress: null, items: [] });
    expect(later.targets).toMatchObject({ total: 0, averageAchievement: null, items: [] });
    const ahead = await team(org.managerA, { period: '2027-Q1' });
    expect(ahead.period.key).toBe('2027-Q1');
    expect(ahead.series).toEqual({ weeks: [], values: [] });
    expect(ahead.goals).toMatchObject({ total: 0, averageProgress: null });
    expect(ahead.reviews).toBeNull();
    const past = await team(org.managerA, { period: '2026-Q3' });
    expect(past.period.key).toBe('2026-Q3');
    expect(past.series.weeks.at(-1)).toBe('2026-09-30');
    const now = await team(org.managerA);
    expect(now.series.weeks.at(-1)).toBe('2026-12-09');
  });
});

describe('a quarter other than the running one: every figure and list is that quarter\'s, except the attention list, which is today\'s', () => {
  it('a past quarter with records: the last 1:1, the 1:1s, the review cycle and the grades are those inside it', async () => {
    const t = await team(org.managerA, { period: '2026-Q3' });
    const a1 = t.people.find((m) => m.person.id === org.reportA1.id);
    expect(a1).toMatchObject({ lastOneOnOneOn: '2026-09-10', nextOneOnOneOn: null, oneOnOnesHeld: 1, reviewStage: 'awaiting_manager' });
    expect(t.reviews).toEqual({ cycleName: 'Second half review', total: 2, done: 1 });
    const p = await personPage(org.managerA, org.reportA1, { period: '2026-Q3' });
    expect(p.oneOnOnes.meetings.map((m) => [m.scheduledOn, m.state])).toEqual([['2026-09-10', 'completed']]);
    expect(p.oneOnOnes).toMatchObject({ held: 1, lastOn: '2026-09-10', openActions: 0, overdueActions: 0 });
    expect(p.review).toEqual({ cycleName: 'Second half review', stage: 'awaiting_manager' });
    expect(p.grades).toEqual([]);
    expect(p.checkins).toEqual({ lastOn: null, nextDueOn: null, overdue: 0 });
    // the first half's cycle is closed: it and its published grade belong to the second quarter
    const q2 = await personPage(org.managerA, org.reportA1, { period: '2026-Q2' });
    expect(q2.review).toEqual({ cycleName: 'First half review', stage: 'published' });
    expect(q2.grades.map((g) => g.cycleName)).toEqual(['First half review']);
    expect(q2.oneOnOnes.meetings).toEqual([]);
  });

  it('a past quarter with nothing in it: no date, no cycle, no grade, no meeting, nothing carried over from now', async () => {
    const t = await team(org.managerA, { period: '2025-Q1' });
    expect(t.people.map((m) => [m.lastOneOnOneOn, m.nextOneOnOneOn, m.lastCheckinOn, m.reviewStage, m.oneOnOnesHeld])).toEqual([
      [null, null, null, null, 0],
      [null, null, null, null, 0],
    ]);
    expect(t.reviews).toBeNull();
    expect(t.oneOnOnes).toEqual({ held: 0, previousHeld: 0 });
    const p = await personPage(org.managerA, org.reportA1, { period: '2025-Q1' });
    expect(p.oneOnOnes).toEqual({ held: 0, previousHeld: 0, lastOn: null, openActions: 0, overdueActions: 0, meetings: [] });
    expect(p.checkins).toEqual({ lastOn: null, nextDueOn: null, overdue: 0 });
    expect(p.review).toBeNull();
    expect(p.grades).toEqual([]);
    expect(p.feedback).toMatchObject({ received: 0, given: 0 });
  });

  it('a future quarter: only what is booked inside it, and no cycle, grade or past date', async () => {
    const t = await team(org.managerA, { period: '2027-Q1' });
    const a1 = t.people.find((m) => m.person.id === org.reportA1.id);
    expect(a1).toMatchObject({ lastOneOnOneOn: null, nextOneOnOneOn: '2027-01-12', oneOnOnesHeld: 0, reviewStage: null });
    expect(t.people.find((m) => m.person.id === org.reportA2.id)).toMatchObject({ lastOneOnOneOn: null, nextOneOnOneOn: null });
    const p = await personPage(org.managerA, org.reportA1, { period: '2027-Q1' });
    expect(p.oneOnOnes.meetings.map((m) => [m.scheduledOn, m.state])).toEqual([['2027-01-12', 'scheduled']]);
    expect(p.oneOnOnes).toMatchObject({ held: 0, lastOn: null });
    expect(p.checkins).toEqual({ lastOn: null, nextDueOn: null, overdue: 0 });
    expect(p.review).toBeNull();
    expect(p.grades).toEqual([]);
  });

  it('keeps the attention list today\'s in every quarter: the same items in a past one, an empty one and a future one', async () => {
    const now = await team(org.managerA);
    expect(now.attention.length).toBeGreaterThan(0);
    for (const period of ['2026-Q3', '2025-Q1', '2027-Q1']) {
      const t = await team(org.managerA, { period });
      expect(t.attention, period).toEqual(now.attention);
      expect(t.people.map((m) => m.attention), period).toEqual(now.people.map((m) => m.attention));
      const p = await personPage(org.managerA, org.reportA1, { period });
      expect(p.attention, period).toEqual({ checkinsOverdue: 0, goalsNotUpdated: 1, reviewsWaiting: 1, actionsOverdue: 1, goalsAtRisk: 1, targetsBehind: 1 });
    }
    // while the figures beside it are the quarter's: in the third quarter only the first goal had begun, and it was on track
    const q3 = await personPage(org.managerA, org.reportA1, { period: '2026-Q3' });
    expect(q3.goals).toMatchObject({ total: 1, atRisk: 0, offTrack: 0 });
  });

  it('counts a closed quarter\'s goals by the status they closed with, the same on Home, My team and a person\'s page, and lists who to look at first from that quarter\'s figures', async () => {
    const now = await home(org.managerA);
    const q3 = await home(org.managerA, { period: '2026-Q3' });
    const t3 = await team(org.managerA, { period: '2026-Q3' });
    // the one goal of the third quarter that is at risk is closed: it is counted as the Goals page counts it, by the status it has
    expect(t3.goals).toMatchObject({ total: 2, onTrack: 1, atRisk: 1, offTrack: 0, closed: 1 });
    expect(q3.team?.goalsAtRisk).toBe(t3.goals.atRisk + t3.goals.offTrack);
    expect(q3.team?.people.map((x) => [x.person.id, x.goals, x.averageProgress, x.targetsBehind])).toEqual([[org.reportA2.id, 1, 100, 0]]);
    // the running quarter: who needs a look today, with that quarter's own figures
    const t4 = await team(org.managerA);
    expect(now.team?.goalsAtRisk).toBe(t4.goals.atRisk + t4.goals.offTrack);
    expect(now.team?.goalsAtRisk).toBe(2);
    // a quarter with nothing in it has no one to list, and nothing from today in it
    for (const period of ['2025-Q1', '2027-Q3']) {
      const h = await home(org.managerA, { period });
      expect(h.team?.people, period).toEqual([]);
      expect(h.team?.goalsAtRisk, period).toBe(0);
    }
  });
});

describe('the team: the same numbers as Home\'s team block', () => {
  it('has the team\'s average progress and its chart as Home\'s manager block draws them', async () => {
    const h = await home(org.managerA);
    const t = await team(org.managerA);
    expect(h.team).not.toBeNull();
    expect(t.goals.averageProgress).toBe(h.team?.averageProgress);
    expect(t.series.values).toEqual(h.goals.series.compare?.values);
    expect(t.series.weeks).toEqual(h.goals.series.weeks);
    expect(t.people.map((m) => m.person.displayName)).toEqual(['Report A1', 'Report A2']);
    // the open reviews Manager A still owes are Home's assessments waiting
    expect(t.people.reduce((sum, m) => sum + m.attention.reviewsWaiting, 0)).toBe(h.team?.assessmentsWaiting);
  });

  it('adds up: the status counts of the people, the change since the last quarter, the reviews done and the feedback given', async () => {
    const t = await team(org.managerA);
    expect(t.goals).toMatchObject({ total: 3, onTrack: 1, atRisk: 1, offTrack: 1, closed: 0, previousTotal: 2 });
    // current progress: A1 60 and 10, A2 40; last quarter's goals when it ended: A1's 20 and A2's closed 100
    expect(t.goals.averageProgress).toBe(37);
    expect(t.goals.progressChange).toBe(-23);
    expect(t.targets).toMatchObject({ total: 2, previousTotal: 1 });
    expect(t.oneOnOnes).toEqual({ held: 2, previousHeld: 1 }); // 15 Nov with Manager A, 25 Nov between the two (once); the head's own one is not the team's
    expect(t.reviews).toEqual({ cycleName: 'Second half review', total: 2, done: 1 });
    expect(t.feedbackGiven).toBe(1);
    expect(t.attention.map((a) => [a.person.displayName, a.kind, a.count])).toEqual([
      ['Report A1', 'goals_not_updated', 1],
      ['Report A1', 'reviews_waiting', 1],
      ['Report A1', 'actions_overdue', 1],
      ['Report A1', 'goals_at_risk', 1],
      ['Report A1', 'targets_behind', 1],
      ['Report A2', 'goals_not_updated', 1], // its key result has had no update since it was made
      ['Report A2', 'goals_at_risk', 1],
    ]);
  });

  it('has the quarter and the picker as Home does', async () => {
    const h = await home(org.managerA);
    const t = await team(org.managerA);
    expect(t.period).toEqual(h.period);
    expect(t.periods).toEqual(h.periods);
    expect(t.today).toBe(h.today);
  });
});

describe('scope', () => {
  it('shows a manager everyone below them at any depth, with who they manage directly', async () => {
    const t = await team(org.head);
    expect(t.people.map((m) => [m.person.displayName, m.direct])).toEqual([
      ['Manager A', true],
      ['Manager B', true],
      ['Report A1', false],
      ['Report A2', false],
      ['Report B1', false],
    ]);
    const a = await team(org.managerA);
    expect(a.people.every((m) => m.direct)).toBe(true);
  });

  it('opens a report for their manager, and for a manager above them (a skip-level)', async () => {
    expect((await personPage(org.managerA, org.reportA1)).person.id).toBe(org.reportA1.id);
    const skip = await personPage(org.head, org.reportA1);
    expect(skip.person.id).toBe(org.reportA1.id);
    expect(skip.direct).toBe(false);
  });

  it('answers NOT_FOUND to a peer, to a report asking upward, to another team\'s manager and to someone with no reports; and the same to an unknown id', async () => {
    const cases: [string, TestPerson, TestPerson | string][] = [
      ['a peer', org.reportA2, org.reportA1],
      ['upward', org.reportA1, org.managerA],
      ['another team', org.managerB, org.reportA1],
      ['a report of another manager', org.managerA, org.reportB1],
      ['oneself, with no reports', org.reportA1, org.reportA1],
      ['an unknown id', org.managerA, uuid()],
    ];
    const answers: unknown[] = [];
    for (const [name, viewer, subject] of cases) {
      const caught = await personPage(viewer, subject).then(() => null, (error: unknown) => error);
      expect(caught, name).toMatchObject({ code: 'NOT_FOUND' });
      answers.push(JSON.stringify({ code: (caught as { code: string }).code, details: (caught as { details?: unknown }).details ?? null }));
    }
    // existence is not told apart: every refusal looks like the unknown id's
    expect(new Set(answers).size).toBe(1);
  });

  it('lets an admin open anyone, and gives an admin with no reports an empty team', async () => {
    const b1 = await personPage(org.admin, org.reportB1);
    expect(b1.person.displayName).toBe('Report B1');
    expect(b1.direct).toBe(false);
    expect(b1.oneOnOnes.meetings).toEqual([]);
    expect((await personPage(org.admin, org.managerA)).person.displayName).toBe('Manager A');
    const t = await team(org.admin);
    expect(t.people).toEqual([]);
    expect(t.goals).toMatchObject({ total: 0, averageProgress: null });
    expect(t.targets.averageAchievement).toBeNull();
    expect(t.reviews).toBeNull();
    expect(t.attention).toEqual([]);
  });

  it('gives someone with no reports an empty team, not an error, with no figure invented', async () => {
    const t = await team(org.reportB1);
    expect(t.people).toEqual([]);
    expect(t.goals).toMatchObject({ total: 0, averageProgress: null, progressChange: null });
    expect(t.oneOnOnes).toEqual({ held: 0, previousHeld: 0 });
    expect(t.series.values.every((v) => v === null)).toBe(true);
    expect(t.periods.current).toBe('2026-Q4');
  });

  it('does not take an unlisted person for a report: someone who has left is out of the manager\'s reach, and an admin may still open them', async () => {
    const gone = await addPerson('Former Report A', { managerId: org.managerA.id, status: 'exited' });
    await expect(personPage(org.managerA, gone)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await team(org.managerA)).people.map((m) => m.person.displayName)).toEqual(['Report A1', 'Report A2']);
    expect((await personPage(org.admin, gone)).person.displayName).toBe('Former Report A');
  });
});

describe('no words, no reviewers', () => {
  const FORBIDDEN_KEYS = /^(text|note|notes|body|answer|answers|comment|comments|reviewer|reviewers|author|description|talkingPoints|actionItems)$/;
  const walk = (value: unknown, path: string, found: string[]): void => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, found));
    else if (value !== null && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (FORBIDDEN_KEYS.test(key)) found.push(`${path}.${key}`);
        walk(v, `${path}.${key}`, found);
      }
    }
  };

  it('carries no sealed marker, no free-text key and no reviewer in either answer, for a manager, a skip-level or an admin', async () => {
    const answers: [string, unknown][] = [
      ['team', await team(org.managerA)],
      ['team of the head', await team(org.head)],
      ['person', await personPage(org.managerA, org.reportA1)],
      ['person as skip-level', await personPage(org.head, org.reportA1)],
      ['person as admin', await personPage(org.admin, org.reportA1)],
    ];
    for (const [name, answer] of answers) {
      expect(JSON.stringify(answer), name).not.toContain(SECRET);
      const found: string[] = [];
      walk(answer, name, found);
      expect(found, name).toEqual([]);
    }
  });

  it('names exactly these keys for a member and for a person (a field added to either must be considered here)', async () => {
    const t = await team(org.managerA);
    expect(Object.keys(t).sort()).toEqual(['attention', 'feedbackGiven', 'goals', 'oneOnOnes', 'people', 'period', 'periods', 'reviews', 'series', 'targets', 'today']);
    expect(Object.keys(t.people[0] ?? {}).sort()).toEqual(
      ['attention', 'direct', 'feedbackReceived', 'goalProgress', 'goals', 'lastCheckinOn', 'lastOneOnOneOn', 'nextOneOnOneOn', 'oneOnOnesHeld', 'person', 'reviewStage', 'targetAchievement', 'targets'].sort(),
    );
    expect(Object.keys(t.attention[0] ?? {}).sort()).toEqual(['count', 'kind', 'person']);
    const p = await personPage(org.managerA, org.reportA1);
    expect(Object.keys(p).sort()).toEqual(['attention', 'checkins', 'direct', 'feedback', 'goals', 'grades', 'joinedOn', 'oneOnOnes', 'period', 'periods', 'person', 'review', 'targets', 'today']);
    expect(Object.keys(p.goals.items[0] ?? {}).sort()).toEqual(['closed', 'id', 'progress', 'status', 'title']);
    expect(Object.keys(p.targets.items[0] ?? {}).sort()).toEqual(['achievement', 'elapsedPercent', 'id', 'metricName', 'pace', 'periodLabel']);
    expect(Object.keys(p.oneOnOnes.meetings[0] ?? {}).sort()).toEqual(['id', 'scheduledOn', 'startTime', 'state']);
    expect(Object.keys(p.oneOnOnes).sort()).toEqual(['held', 'lastOn', 'meetings', 'openActions', 'overdueActions', 'previousHeld']);
    expect(Object.keys(p.feedback).sort()).toEqual(['given', 'previousReceived', 'received', 'requested']);
    expect(Object.keys(p.checkins).sort()).toEqual(['lastOn', 'nextDueOn', 'overdue']);
    expect(Object.keys(p.review ?? {}).sort()).toEqual(['cycleName', 'stage']);
  });

  it('leaves the database as it found it: both reads write nothing', async () => {
    const before = await rows<{ n: number }>(`SELECT (SELECT COUNT(*) FROM audit_event) AS n`).catch(() => [{ n: 0 }]);
    await team(org.managerA);
    await personPage(org.managerA, org.reportA1);
    const after = await rows<{ n: number }>(`SELECT (SELECT COUNT(*) FROM audit_event) AS n`).catch(() => [{ n: 0 }]);
    expect(after).toEqual(before);
  });
});
