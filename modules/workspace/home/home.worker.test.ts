// The home dashboard (API-330, API-331) at handler level, on a database as production starts (migrations only) with the
// test organisation and rows written the way the other modules write them. Every person is synthetic. Sealed columns
// hold a marker, and no answer may ever carry it.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsHome } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import type { WsContext } from '../core/index.ts';
import { call, createTestOrg, rows, type TestOrg, type TestPerson } from '../core/testkit.ts';
import { homeEndpoints } from './endpoints.ts';

let org: TestOrg;
const SECRET = 'SECRET-MARKER';
const CREATED = '2026-08-20T04:00:00.000Z';
const run = (sql: string, ...binds: unknown[]) => env.DB.prepare(sql).bind(...binds).run();

async function objective(owner: TestPerson, o: { title: string; state?: string; status?: string; level?: string; approval?: string; from?: string; to?: string; weight?: number; created?: string; decidedBy?: string }): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_objective (id, level, owner_person_id, title, period_key, period_from, period_to, state, status, weight, approval_state, decided_by_person_id,
       created_by_person_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, '2026-Q4', ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?3, ?12, ?12)`,
    id, o.level ?? 'individual', owner.id, o.title, o.from ?? '2026-10-01', o.to ?? '2026-12-31', o.state ?? 'active', o.status ?? 'on_track', o.weight ?? 0, o.approval ?? 'not_required',
    o.decidedBy ?? null, o.created ?? '2026-10-05T04:00:00.000Z',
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

const item = (meetingId: string, owner: TestPerson, due: string, kind = 'action_item') =>
  run(
    `INSERT INTO ws_meeting_item (id, meeting_id, kind, text_ct, author_person_id, owner_person_id, due_on, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7, ?7)`,
    uuid(), meetingId, kind, `v1.${SECRET}`, owner.id, due, CREATED,
  );

const note = (meetingId: string, author: TestPerson, visibility: string) =>
  run(`INSERT INTO ws_meeting_note (id, meeting_id, author_person_id, visibility, body_ct, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`, uuid(), meetingId, author.id, visibility, `v1.${SECRET}`, CREATED);

async function request(subject: TestPerson, by: TestPerson, r: { title: string; state?: string; due?: string; releasedAt?: string; createdAt?: string }): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, title, questions_json, due_on, anonymity, state, released_at, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, '[]', ?5, 'anonymous', ?6, ?7, ?8, ?8)`,
    id, subject.id, by.id, r.title, r.due ?? null, r.state ?? 'open', r.releasedAt ?? null, r.createdAt ?? '2026-11-20T04:00:00.000Z',
  );
  return id;
}

const reviewer = (requestId: string, who: TestPerson, state: 'pending' | 'submitted') =>
  run(
    `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at) VALUES (?1, ?2, ?3, 'peer', ?4, ?5, ?6, ?7, ?7)`,
    uuid(), requestId, who.id, state, state === 'submitted' ? `v1.${SECRET}` : null, state === 'submitted' ? '2026-11-25T04:00:00.000Z' : null, CREATED,
  );

/** Feedback given unasked, as API-268 writes it: a released request of kind given, with its author's answer. */
async function given(subject: TestPerson, by: TestPerson, at: string): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, anonymity, state, released_at, released_by_person_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, 'given', 'Feedback given', '[]', 'named', 'released', ?4, ?3, ?4, ?4)`,
    id, subject.id, by.id, at,
  );
  await run(
    `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at) VALUES (?1, ?2, ?3, 'peer', 'submitted', ?4, ?5, ?5, ?5)`,
    uuid(), id, by.id, `v1.${SECRET}`, at,
  );
  return id;
}

const SCALE = JSON.stringify([{ key: 'meets', label: 'Meets expectations', description: '', band: 'medium', expectedShare: 50 }]);

async function cycle(state: string, created = CREATED): Promise<string> {
  const id = uuid();
  await run(
    `INSERT INTO ws_review_cycle (id, name, period_from, period_to, self_due_on, manager_due_on, grade_scale_json, questions_json, state, created_by_person_id, created_at, updated_at)
     VALUES (?1, 'Half-year review', '2026-07-01', '2026-12-31', '2026-12-15', '2026-12-22', ?2, '[]', ?3, ?4, ?5, ?5)`,
    id, SCALE, state, org.admin.id, created,
  );
  return id;
}

async function review(cycleId: string, subject: TestPerson, manager: TestPerson): Promise<string> {
  const id = uuid();
  await run(`INSERT INTO ws_review (id, cycle_id, subject_person_id, manager_person_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)`, id, cycleId, subject.id, manager.id, CREATED);
  return id;
}

const home = async (person: TestPerson, query: Record<string, string> = {}, ctx?: WsContext) =>
  call<WsHome>(homeEndpoints, 'API-330', ctx ?? (await org.ctx(person)), { query });

let ids: { g1: string; g2: string; g3: string; t1: string; m1: string; r1: string; review: string; kr2: string };

beforeAll(async () => {
  org = await createTestOrg();
  const { managerA, reportA1, reportA2, managerB, reportB1 } = org;

  // Report A1: one goal that began before the quarter (60 now, 20 when the last quarter ended), one at risk whose key
  // result has not been updated for weeks, and a draft the manager sent back
  const g1 = await objective(reportA1, { title: 'Grow renewals', from: '2026-07-01', created: CREATED, weight: 60 });
  const kr1 = await keyResult(g1, reportA1, { title: 'Renewal rate', current: 60000, created: CREATED });
  await update(kr1, reportA1, 20000, '2026-09-15T04:00:00.000Z');
  await update(kr1, reportA1, 60000, '2026-12-03T04:00:00.000Z');
  const g2 = await objective(reportA1, { title: 'Cut onboarding time', status: 'at_risk', weight: 40 });
  const kr2 = await keyResult(g2, reportA1, { title: 'Days to first value', current: 10000 });
  await update(kr2, reportA1, 10000, '2026-11-01T04:00:00.000Z');
  const g3 = await objective(reportA1, { title: 'Draft: mentoring', state: 'draft', approval: 'returned' });
  // Report A2 sent a goal for approval, which Manager A and the head may decide
  await objective(reportA2, { title: 'Draft: pricing', state: 'draft', approval: 'submitted' });
  // Report B1 has goals of their own, which nobody in department A may see
  await objective(reportB1, { title: 'Hidden B1 goal' });

  // a target set for A1 that is behind pace, and one from the last quarter
  const t1 = await target(reportA1, managerA, { name: 'Calls made', from: '2026-10-01', to: '2026-12-31' });
  await entry(t1, reportA1, '2026-11-01', 30000);
  const old = await target(reportA1, managerA, { name: 'Calls made (Q3)', from: '2026-07-01', to: '2026-09-30', state: 'archived', label: 'Q3' });
  await entry(old, reportA1, '2026-08-01', 70000);

  // one-on-ones: tomorrow's, with an overdue action item for A1 and both kinds of note; one held this quarter, one last
  const m1 = await meeting(managerA, reportA1, '2026-12-10');
  await item(m1, reportA1, '2026-12-08');
  await note(m1, managerA, 'private');
  await note(m1, reportA1, 'shared');
  await meeting(managerA, reportA1, '2026-11-15', 'completed');
  await meeting(managerA, reportA1, '2026-09-10', 'completed');

  // 360: A1 is asked about A2; A1 answered another request earlier; a request about A1 was released this quarter
  const r1 = await request(reportA2, managerA, { title: 'Q4 peer view', due: '2026-12-12' });
  await reviewer(r1, reportA1, 'pending');
  const r2 = await request(reportA2, managerA, { title: 'Mid-year peer view', state: 'closed' });
  await reviewer(r2, reportA1, 'submitted');
  await request(reportA1, managerA, { title: 'About A1', state: 'released', releasedAt: '2026-12-01T04:00:00.000Z' });
  // and A1 gave A2 feedback unasked, once this quarter and once the last
  await given(reportA2, reportA1, '2026-11-20T04:00:00.000Z');
  await given(reportA2, reportA1, '2026-09-10T04:00:00.000Z');

  // a review cycle at the self-review step
  const c = await cycle('self_review');
  const review1 = await review(c, reportA1, managerA);
  await review(c, reportA2, managerA);
  await review(c, reportB1, managerB);

  ids = { g1, g2, g3, t1, m1, r1, review: review1, kr2 };
});

describe('the person: what is theirs', () => {
  it('reads goals, targets, one-on-ones, feedback and the review, with changes against the last period', async () => {
    const h = await home(org.reportA1);
    expect(h.period).toEqual({ key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' });
    expect(h.today).toBe('2026-12-09');
    expect(h.greeting).toBe('morning');
    expect(h.me.displayName).toBe('Report A1');
    expect(h.isManager).toBe(false);
    expect(h.isAdmin).toBe(false);

    expect(h.goals).toMatchObject({ total: 2, onTrack: 1, atRisk: 1, offTrack: 0, closed: 0, previousTotal: 1, averageProgress: 35, progressChange: 15 }); // 35 now against last quarter's 20 when it ended
    expect(h.goals.trend.length).toBeGreaterThanOrEqual(2);
    expect(h.goals.series.mine.at(-1)).toBe(h.goals.averageProgress); // the chart's last point is the tile's figure
    expect(h.goals.trend.at(-1)).toBe(35);
    expect(h.goals.top.map((g) => g.title)).toEqual(['Cut onboarding time', 'Grow renewals']); // at risk first
    expect(h.goals.drafts).toMatchObject({ total: 1, returned: 1, items: [{ id: ids.g3, state: 'returned' }] });

    expect(h.targets).toMatchObject({ total: 1, behind: 1, averageAchievement: 30, previousTotal: 1 });
    expect(h.targets.top[0]).toMatchObject({ id: ids.t1, metricName: 'Calls made', achievement: 30, pace: 'behind' });
    expect(h.targets.previousBehind).not.toBeNull();

    expect(h.oneOnOnes).toMatchObject({ held: 1, previousHeld: 1, openActions: 1, overdueActions: 1 });
    expect(h.oneOnOnes.upcoming).toEqual([{ id: ids.m1, with: { id: org.managerA.id, displayName: 'Manager A' }, scheduledOn: '2026-12-10', startTime: null }]);

    // given is what they gave unasked (the Given tab); the request A1 answered is not counted there
    expect(h.feedback).toMatchObject({ requested: 0, previousRequested: 0, toGive: 1, received: 1, previousReceived: 0, given: 1, previousGiven: 1 });
    expect(h.review).toMatchObject({ cycleName: 'Half-year review', cycleState: 'self_review', next: 'write_self', selfSubmitted: false, grade: null });
    expect(h.team).toBeNull();
    expect(h.setup).toBeNull();
  });

  it('draws the charts: the quarter\'s weeks of progress against the company, and the months of the quarter for achievement, one-on-ones and feedback, and the cycle', async () => {
    const h = await home(org.reportA1);
    expect(h.goals.series.weeks).toHaveLength(10); // the week-ends of the quarter so far: 7 Oct to 9 Dec, none before it began
    expect(h.goals.series.weeks[0]).toBe('2026-10-07');
    expect(h.goals.series.weeks.at(-1)).toBe('2026-12-09');
    expect(h.goals.series.mine.at(-1)).toBe(35); // where the goals stand today
    expect(h.goals.series.mine[0]).toBe(10); // 7 Oct, the quarter's first week-end: the first goal had 20 since 15 Sep, the second (made 5 Oct) none yet
    expect(h.goals.series.compare).toEqual({ kind: 'company', values: h.goals.series.weeks.map(() => null) }); // no company goal in this data
    // the months of the quarter chosen (Q4: October to the current month), never the months of another quarter
    expect(h.targets.byMonth.map((m) => m.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(h.targets.byMonth.map((m) => m.achievement)).toEqual([0, 30, 30]);
    expect(h.oneOnOnes.heldByMonth).toEqual([
      { month: '2026-10', count: 0 },
      { month: '2026-11', count: 1 },
      { month: '2026-12', count: 0 },
    ]);
    expect(h.feedback.receivedByMonth.at(-1)).toEqual({ month: '2026-12', count: 1 });
    expect(h.cycle).toMatchObject({ name: 'Half-year review', scope: 'self', total: 1, selfDone: 0, managerDone: 0, published: 0 });
    expect(JSON.stringify(h)).not.toContain(SECRET);
  });

  it('compares a manager with their team, and shows an admin the whole cycle as counts', async () => {
    const manager = await home(org.managerA);
    expect(manager.goals.series.compare?.kind).toBe('team');
    expect(manager.goals.series.compare?.values).toHaveLength(10);
    expect(manager.cycle).toMatchObject({ scope: 'team', total: 2 }); // their reports A1 and A2, and not B1
    // a manager's own review is not in it: "of N" is the people the Reviews page's Team tab lists, so N is the same on both
    const [cycleRow] = await rows<{ id: string }>('SELECT id FROM ws_review_cycle');
    const own = await review(cycleRow!.id, org.managerA, org.head);
    expect((await home(org.managerA)).cycle).toMatchObject({ scope: 'team', total: 2 });
    await run('DELETE FROM ws_review WHERE id = ?1', own);
    const admin = await home(org.admin);
    expect(admin.cycle).toMatchObject({ scope: 'company', total: 3 });
  });

  it('lists what needs them, the most urgent first, and groups nothing that is few', async () => {
    const h = await home(org.reportA1);
    const kinds = h.attention.map((a) => a.kind);
    expect(kinds).toEqual(['action_items_due', 'self_review', 'feedback_to_give', 'key_result_stale', 'target_behind', 'goal_returned', 'meeting_soon']);
    expect(h.attention[0]).toMatchObject({ kind: 'action_items_due', id: ids.m1, detail: 'Manager A', dueOn: '2026-12-08', count: 1 }); // overdue comes first
    expect(h.attention.find((a) => a.kind === 'feedback_to_give')).toMatchObject({ id: ids.r1, title: 'Q4 peer view', detail: 'Report A2', dueOn: '2026-12-12' });
    expect(h.attention.find((a) => a.kind === 'key_result_stale')).toMatchObject({ id: ids.g2, title: 'Days to first value', detail: 'Cut onboarding time' });
    expect(h.attention.find((a) => a.kind === 'self_review')).toMatchObject({ id: ids.review, dueOn: '2026-12-15' });
  });

  it("keeps the behind-pace targets of today's quarter in the list whichever quarter is chosen, and lists none of that quarter's own", async () => {
    const today = (await home(org.reportA1)).attention.find((a) => a.kind === 'target_behind');
    expect(today).toMatchObject({ id: ids.t1 });
    // a target of Q3 that is still active and behind pace belongs to Q3's cards, not to today's list
    const ended = await target(org.reportA1, org.managerA, { name: 'Ended in Q3', from: '2026-07-01', to: '2026-09-30', label: 'Q3' });
    await entry(ended, org.reportA1, '2026-08-01', 1000);
    try {
      for (const period of ['2026-Q4', '2026-Q3', '2026-Q2', '2026-Q1', '2027-Q3']) {
        const h = await home(org.reportA1, { period });
        expect(h.attention.filter((a) => a.kind === 'target_behind').map((a) => a.id)).toEqual([ids.t1]);
        expect(h.attention.map((a) => a.kind)).toEqual((await home(org.reportA1)).attention.map((a) => a.kind));
      }
      // while Q3's own cards still count it
      expect((await home(org.reportA1, { period: '2026-Q3' })).targets.behind).toBeGreaterThan(0);
    } finally {
      await run(`DELETE FROM ws_target_entry WHERE target_id = ?1`, ended);
      await run(`DELETE FROM ws_target WHERE id = ?1`, ended);
    }
  });

  it('never returns a title it was not given, a note, an answer or a text that is sealed', async () => {
    const text = JSON.stringify(await home(org.reportA1));
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('Hidden B1 goal');
  });

  it('ticks the getting-started list from real activity', async () => {
    const h = await home(org.reportA1);
    expect(h.checklists).toHaveLength(1);
    expect(h.checklists[0]).toMatchObject({ audience: 'everyone', dismissed: false });
    expect(h.checklists[0]?.steps.map((s) => [s.id, s.done])).toEqual([
      ['first_goal', true],
      ['key_result', true],
      ['progress_update', true],
      ['one_on_one', true],
      ['feedback', true],
    ]);
    const fresh = await home(org.reportB1);
    expect(fresh.checklists[0]?.steps.filter((s) => s.done).map((s) => s.id)).toEqual(['first_goal']); // a goal, but no key result yet
    // answering a request about yourself is not giving a colleague feedback
    const own = await request(org.reportB1, org.managerB, { title: 'About B1' });
    await run(
      `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at) VALUES (?1, ?2, ?3, 'self', 'submitted', ?4, ?5, ?5, ?5)`,
      uuid(), own, org.reportB1.id, `v1.${SECRET}`, CREATED,
    );
    const after = await home(org.reportB1);
    expect(after.checklists[0]?.steps.find((s) => s.id === 'feedback')?.done).toBe(false);
  });

  it('switches the window to an earlier quarter, and the one before it', async () => {
    const q3 = await home(org.reportA1, { period: '2026-Q3' });
    expect(q3.period).toEqual({ key: '2026-Q3', from: '2026-07-01', to: '2026-09-30', previousFrom: '2026-04-01', previousTo: '2026-06-30' });
    expect(q3.today).toBe('2026-12-09'); // only the window moves
    expect(q3.oneOnOnes.held).toBe(1);
    const q1 = await home(org.reportA1, { period: '2026-Q1' });
    expect(q1.period).toMatchObject({ from: '2026-01-01', to: '2026-03-31', previousFrom: '2025-10-01', previousTo: '2025-12-31' }); // Q4 of the year before
    expect(q1.goals.total).toBe(0);
    const current = await home(org.reportA1, { period: '2026-Q4' });
    expect(current.period.key).toBe('2026-Q4');
    expect(current.goals.total).toBe(2); // the same as no period at all
  });

  it('offers the quarters from the first joiner to the current one, oldest first', async () => {
    const h = await home(org.reportA1);
    expect(h.periods.current).toBe('2026-Q4');
    // no one has a joining date, so it is the day the first record was made (today, in this test): the current quarter alone
    expect(h.periods.quarters).toEqual(['2026-Q4']);
    expect(h.periods.quarters.at(-1)).toBe(h.period.key);
    await run(`UPDATE person SET joined_on = '2024-11-04', version = version + 1 WHERE id = ?1`, org.reportB1.id);
    try {
      const earlier = await home(org.reportA1);
      expect(earlier.periods.quarters).toEqual(['2024-Q4', '2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    } finally {
      await run(`UPDATE person SET joined_on = NULL, version = version + 1 WHERE id = ?1`, org.reportB1.id);
    }
  });

  it('draws every chart of a closed quarter from that quarter, and shows no cycle that did not cover it', async () => {
    const q3 = await home(org.reportA1, { period: '2026-Q3' });
    expect(q3.goals.series.weeks.at(-1)).toBe('2026-09-30'); // the chart ends where the quarter ended, not today
    expect(q3.targets.byMonth.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(q3.oneOnOnes.heldByMonth.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(q3.feedback.receivedByMonth.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09']);
    const q1 = await home(org.reportA1, { period: '2026-Q1' });
    expect(q1.goals.series.weeks.at(-1)).toBe('2026-03-31');
    expect(q1.goals.series.mine.every((v) => v === null)).toBe(true);
    expect(q1.goals.trend).toEqual([]);
    expect(q1.targets.byMonth.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(q1.targets.byMonth.every((m) => m.achievement === null)).toBe(true);
    expect(q1.oneOnOnes.heldByMonth.every((m) => m.count === 0)).toBe(true);
    // the half-year cycle (Jul to Dec 2026) did not cover Q1, so Q1 has no cycle; the quarters it did cover have it
    expect(q1.cycle).toBeNull();
    expect((await home(org.admin, { period: '2026-Q4' })).cycle).not.toBeNull();
  });

  it('answers a quarter that has not begun as an empty quarter, not an error', async () => {
    const future = await home(org.reportA1, { period: '2027-Q3' });
    expect(future.period.key).toBe('2027-Q3');
    expect(future.goals).toMatchObject({ total: 0, averageProgress: null, trend: [], series: { weeks: [], mine: [] } });
    expect(future.targets).toMatchObject({ total: 0, averageAchievement: null, trend: [], byMonth: [] });
    expect(future.oneOnOnes).toMatchObject({ held: 0, heldByMonth: [] });
    expect(future.feedback).toMatchObject({ received: 0, receivedByMonth: [] });
    expect(future.cycle).toBeNull();
    expect(future.periods.current).toBe('2026-Q4'); // the picker still stops at the current quarter
    const manager = await home(org.managerA, { period: '2027-Q3' });
    expect(manager.team).toMatchObject({ averageProgress: null, goalsAtRisk: 0, targetsBehind: 0 });
  });

  it('refuses a quarter that is not one', async () => {
    await expect(home(org.reportA1, { period: 'decade' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(home(org.reportA1, { period: 'quarter' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(home(org.reportA1, { period: '2026-Q5' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(home(org.reportA1, { period: '2026-Q4' })).resolves.toBeTruthy(); // the current one is fine
  });
});

describe('a manager: the people below them, and no one else', () => {
  it('sees their reports, the goals waiting for them, and what is behind', async () => {
    const h = await home(org.managerA);
    expect(h.isManager).toBe(true);
    expect(h.team).toMatchObject({ reports: 2, approvalsWaiting: 1, targetsBehind: 1, assessmentsWaiting: 0, goalsAtRisk: 1 });
    expect(h.team?.people[0]).toMatchObject({ person: { displayName: 'Report A1' }, goals: 2, targetsBehind: 1 });
    expect(h.attention.find((a) => a.kind === 'approvals_waiting')).toMatchObject({ id: null, count: 1 });
    expect(h.checklists.map((c) => c.audience)).toEqual(['everyone', 'manager']);
    const manager = h.checklists[1];
    expect(manager?.steps.find((s) => s.id === 'meet_reports')).toMatchObject({ done: false, progress: { done: 1, total: 2 } });
    expect(manager?.steps.find((s) => s.id === 'set_target')?.done).toBe(true);
    expect(JSON.stringify(h)).not.toContain('Hidden B1 goal');
  });

  it('counts everyone below the department head, at any depth', async () => {
    const h = await home(org.head);
    expect(h.team?.reports).toBe(5);
    expect(h.team?.approvalsWaiting).toBe(1);
  });

  it('is refused the other department: Manager B sees none of department A, and has no basis for the goal waiting in it', async () => {
    const h = await home(org.managerB);
    expect(h.team).toMatchObject({ reports: 1, approvalsWaiting: 0, targetsBehind: 0, goalsAtRisk: 0 });
    expect(h.team?.people).toEqual([]); // Report B1 needs no look, and the list holds only those who do
    const text = JSON.stringify(h);
    for (const hidden of ['Report A1', 'Report A2', 'Grow renewals', 'Calls made', 'Q4 peer view']) expect(text).not.toContain(hidden);
    expect(h.attention.some((a) => a.kind === 'approvals_waiting')).toBe(false);
  });

  it('shows a report no team block and no set-up block, and shows no one else their own data', async () => {
    const h = await home(org.reportB1);
    expect(h.team).toBeNull();
    expect(h.setup).toBeNull();
    expect(h.goals.total).toBe(1);
    expect(h.goals.top.map((g) => g.title)).toEqual(['Hidden B1 goal']);
    expect(h.feedback).toMatchObject({ requested: 0, previousRequested: 0, toGive: 0, received: 0, previousReceived: 0, given: 0, previousGiven: 0 });
    expect(h.oneOnOnes.upcoming).toEqual([]);
    const text = JSON.stringify(h);
    for (const hidden of ['Grow renewals', 'Calls made', 'Q4 peer view', 'Manager A']) expect(text).not.toContain(hidden);
  });

  it('counts the reviews a manager still owes, once the cycle is at that step', async () => {
    await run(`UPDATE ws_review_cycle SET state = 'manager_review'`);
    const h = await home(org.managerA);
    expect(h.team?.assessmentsWaiting).toBe(2);
    expect(h.attention.find((a) => a.kind === 'assessments_waiting')).toMatchObject({ count: 2, dueOn: '2026-12-22' });
    const mine = await home(org.reportA1);
    expect(mine.review).toMatchObject({ cycleState: 'manager_review', next: 'wait', selfSubmitted: false });
    expect(mine.attention.some((a) => a.kind === 'self_review')).toBe(false);
    // in calibration the ones not written are still owed, as the Reviews page's Team tab counts and calls them "Not written"
    await run(`UPDATE ws_review_cycle SET state = 'calibration'`);
    expect((await home(org.managerA)).team?.assessmentsWaiting).toBe(2);
    await run(`UPDATE ws_review_cycle SET state = 'manager_review'`);
  });

  it("shows a published grade to its person only, and asks them to acknowledge it", async () => {
    await run(`UPDATE ws_review_cycle SET state = 'published'`);
    await run(`UPDATE ws_review SET final_grade = 'meets', published_at = '2026-12-08T04:00:00.000Z' WHERE subject_person_id = ?1`, org.reportA1.id);
    const mine = await home(org.reportA1);
    expect(mine.review).toMatchObject({ next: 'acknowledge', grade: 'Meets expectations' });
    expect(mine.attention.find((a) => a.kind === 'review_acknowledge')).toMatchObject({ id: ids.review });
    const other = await home(org.reportA2);
    expect(other.review).toMatchObject({ next: 'wait', grade: null });
    expect(JSON.stringify(await home(org.managerA))).not.toContain('Meets expectations');
  });
});

describe('an admin: the set-up, and the same dashboard as anyone', () => {
  it('sees how far the workspace is set up, and the admin list', async () => {
    const h = await home(org.admin);
    expect(h.isAdmin).toBe(true);
    expect(h.setup).toEqual({ people: 7, departments: 2, companyGoals: 0, reviewCycleStarted: true, reviewCycleActive: true, canInvite: false });
    const admin = h.checklists.find((c) => c.audience === 'admin');
    expect(admin?.steps.map((s) => [s.id, s.done])).toEqual([
      ['add_people', true],
      ['departments', true],
      ['company_goal', false],
      ['review_cycle', true],
    ]);
    await objective(org.admin, { title: 'Company goal', level: 'company' });
    const after = await home(org.admin);
    expect(after.setup?.companyGoals).toBe(1);
    expect(after.checklists.find((c) => c.audience === 'admin')?.steps.find((s) => s.id === 'company_goal')?.done).toBe(true);
  });

  it('counts the company goals of the quarter chosen, and shows the state of the cycle that quarter shows', async () => {
    const goal = await objective(org.admin, { title: 'Company goal Q4', level: 'company' });
    try {
      // the set-up row says what its link lists and what the Review cycle card shows, in every quarter
      const q4 = await home(org.admin, { period: '2026-Q4' });
      // (the test before left one company goal in Q4)
      expect(q4.setup).toMatchObject({ companyGoals: 2, reviewCycleStarted: true, reviewCycleActive: true });
      expect(q4.cycle).not.toBeNull();
      const q3 = await home(org.admin, { period: '2026-Q3' });
      expect(q3.setup?.companyGoals).toBe(0); // the goal belongs to Q4 only
      expect(q3.cycle).not.toBeNull();
      expect(q3.setup).toMatchObject({ reviewCycleStarted: true, reviewCycleActive: true });
      // a quarter no started cycle covers: no cycle on the card, and "Not started" in the row
      const q1 = await home(org.admin, { period: '2026-Q1' });
      expect(q1.cycle).toBeNull();
      expect(q1.setup).toMatchObject({ companyGoals: 0, reviewCycleStarted: false, reviewCycleActive: false });
      const future = await home(org.admin, { period: '2027-Q3' });
      expect(future.setup).toMatchObject({ companyGoals: 0, reviewCycleStarted: false, reviewCycleActive: false });
      // a closed cycle is "started and finished", not active
      await run(`UPDATE ws_review_cycle SET state = 'closed'`);
      expect((await home(org.admin, { period: '2026-Q4' })).setup).toMatchObject({ reviewCycleStarted: true, reviewCycleActive: false });
    } finally {
      await run(`UPDATE ws_review_cycle SET state = 'published'`);
      await run(`DELETE FROM ws_objective WHERE id = ?1`, goal);
    }
  });

  it('says invitations can be sent only when the mail sender is configured', async () => {
    const configured = await org.ctx(org.admin, { env: { GMAIL_SENDER: 'sender@synthetic.example', GMAIL_REFRESH_TOKEN: 'token', OIDC_CLIENT_ID: 'id', OIDC_CLIENT_SECRET: 'secret' } });
    expect((await home(org.admin, {}, configured)).setup?.canInvite).toBe(true);
    const placeholder = await org.ctx(org.admin, { env: { GMAIL_SENDER: '<set me>', GMAIL_REFRESH_TOKEN: 'token', OIDC_CLIENT_ID: 'id', OIDC_CLIENT_SECRET: 'secret' } });
    expect((await home(org.admin, {}, placeholder)).setup?.canInvite).toBe(false);
    const smtp = await org.ctx(org.admin, { env: { SMTP_HOST: 'smtp.synthetic.example', SMTP_PORT: '465', SMTP_USERNAME: 'u', SMTP_PASSWORD: 'p', MAIL_FROM: 'Performance <noreply@synthetic.example>' } });
    expect((await home(org.admin, {}, smtp)).setup?.canInvite).toBe(true); // SMTP alone is a sender
  });
});

describe('the getting-started list: hiding it', () => {
  it('remembers the choice for the person alone, and can bring it back', async () => {
    const set = (person: TestPerson, dismissed: boolean) => org.ctx(person).then((ctx) => call(homeEndpoints, 'API-331', ctx, { body: { audience: 'everyone', dismissed } }));
    expect(await set(org.reportA2, true)).toEqual({ audience: 'everyone', dismissed: true });
    expect((await home(org.reportA2)).checklists[0]?.dismissed).toBe(true);
    expect((await home(org.reportA1)).checklists[0]?.dismissed).toBe(false);
    expect(await rows(`SELECT person_id, key, value_json FROM ws_pref WHERE key LIKE 'home.checklist.%'`)).toEqual([
      { person_id: org.reportA2.id, key: 'home.checklist.everyone', value_json: '{"dismissed":true}' },
    ]);
    await set(org.reportA2, false);
    expect((await home(org.reportA2)).checklists[0]?.dismissed).toBe(false);
  });

  it('takes nothing from the body but an audience and a choice', async () => {
    const ctx = await org.ctx(org.reportA2);
    await expect(call(homeEndpoints, 'API-331', ctx, { body: { audience: 'everyone', dismissed: true, personId: org.reportA1.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(call(homeEndpoints, 'API-331', ctx, { body: { audience: 'owner', dismissed: true } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('an admin viewing as someone', () => {
  it("holds back what the person wrote about others and the lists made for them to act on", async () => {
    const ctx: WsContext = {
      ...(await org.ctx(org.reportA1)),
      viewAs: { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z' as never, expiresAt: '2026-12-09T05:30:00.000Z' as never },
    };
    const h = await home(org.reportA1, {}, ctx);
    expect(h.feedback.given).toBeNull();
    expect(h.feedback.previousGiven).toBeNull();
    expect(h.feedback.toGive).toBe(1);
    expect(h.checklists).toEqual([]);
    expect(h.goals.total).toBe(2);
    expect(JSON.stringify(h)).not.toContain(SECRET);
  });
});

describe('an admin viewing as a reviewer of a request about that admin', () => {
  it('does not learn that the person was asked about them: the request is not listed or counted', async () => {
    const aboutAdmin = await request(org.admin, org.admin, { title: 'About the admin', due: '2026-12-11' });
    await reviewer(aboutAdmin, org.reportA1, 'pending');
    const viewAs = { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z' as never, expiresAt: '2026-12-09T05:30:00.000Z' as never };
    try {
      // the person themself sees it, as API-260's To give does
      const own = await home(org.reportA1);
      expect(own.feedback.toGive).toBe(2);
      expect(own.attention.some((a) => a.id === aboutAdmin)).toBe(true);
      // the admin looking in as them does not, nor anything that names it
      const seen = await home(org.reportA1, {}, { ...(await org.ctx(org.reportA1)), viewAs });
      expect(seen.feedback.toGive).toBe(1);
      expect(seen.attention.some((a) => a.id === aboutAdmin)).toBe(false);
      const text = JSON.stringify(seen);
      expect(text).not.toContain('About the admin');
      expect(text).not.toContain(aboutAdmin);
    } finally {
      await run(`UPDATE ws_feedback_request SET state = 'closed' WHERE id = ?1`, aboutAdmin);
    }
  });
});

describe('the budget', () => {
  it('reads everything in one query', async () => {
    const ctx = await org.ctx(org.head);
    await call(homeEndpoints, 'API-330', ctx, { query: {} });
    expect(ctx.budget.usage().q).toBe(1);
  });
});
