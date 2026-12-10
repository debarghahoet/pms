// Insights on a database as production starts (migrations only, no seed): an empty workspace answers everywhere, the
// figures of a seeded organisation add up and agree with the rows behind them, the day boundaries hold, and a stranger
// is refused each kind of private data the module holds: another team's people, goals, targets, one-on-ones, feedback
// and reviews, and who gave anonymous feedback. Sealed text never appears in an answer. Every person is synthetic.
// The module reads tables other modules write, so the rows are inserted directly.
import { env } from 'cloudflare:test';
import { uuid } from '@pms/platform/ids';
import { addDays, addMs } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsInsightsOverview } from '@pms/contracts/api';
import { seal } from '../core/index.ts';
import { addPerson, call, createTestOrg, NOW, TODAY, type TestOrg } from '../core/testkit.ts';
import { insightsEndpoints } from './endpoints.ts';

let org: TestOrg;
type Who = Parameters<TestOrg['ctx']>[0];

beforeAll(async () => {
  org = await createTestOrg();
});

const overview = async (who: Who, department?: string): Promise<WsInsightsOverview> =>
  call<WsInsightsOverview>(insightsEndpoints, 'API-350', await org.ctx(who), { query: department === undefined ? {} : { department } });
const names = (o: WsInsightsOverview): string[] => o.items.map((item) => item.person.displayName);
const row = (o: WsInsightsOverview, name: string) => {
  const found = o.items.find((item) => item.person.displayName === name);
  if (found === undefined) throw new Error(`no row for ${name}`);
  return found;
};
const DAY = 86_400_000;
const T = '2026-01-01T00:00:00.000Z';
const SECRET = 'SECRET-PLAINTEXT-NOT-FOR-INSIGHTS';

describe('an empty database', () => {
  it('answers an admin with zeros and the people, and an empty review cycle', async () => {
    const got = await overview(org.admin);
    expect(got.people).toBe(7);
    expect(got.truncated).toBe(false);
    expect(names(got)).toEqual(['Department Head A', 'HR Admin A', 'Manager A', 'Manager B', 'Report A1', 'Report A2', 'Report B1']);
    expect(got.departments.map((d) => d.name)).toEqual(['Department A', 'Department B']);
    expect(got.goals).toMatchObject({ active: 0, stale: 0, alignedPercent: null, weekly: [0, 0, 0, 0, 0, 0, 0, 0] });
    expect(got.targets).toEqual({ count: 0, behind: 0, averageAchievement: null, averageElapsed: null });
    expect(got.oneOnOnes).toMatchObject({ held: 0, previousHeld: 0, peopleWithNone: 7 });
    expect(got.feedback).toEqual({ asked: 0, responded: 0, responseRate: null });
    expect(got.reviews).toMatchObject({ cycle: null, total: 0, managerDonePercent: null });
    expect(got.items.every((item) => item.goals === 0 && item.lastOneOnOneOn === null && item.reviewStage === null)).toBe(true);
  });

  it('answers a manager with the people below them, and nobody else', async () => {
    expect(names(await overview(org.managerA))).toEqual(['Report A1', 'Report A2']);
    expect(names(await overview(org.head))).toEqual(['Manager A', 'Manager B', 'Report A1', 'Report A2', 'Report B1']);
  });

  it('answers a person with nobody below them as if the page were not there', async () => {
    for (const who of [org.reportA1, org.reportB1, await addPerson('Product Member A')]) {
      await expect(overview(who)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });
});

// --- seeding ----------------------------------------------------------------------------------------------------------

interface ObjectiveSpec {
  readonly owner: string;
  readonly level?: 'company' | 'department' | 'individual';
  readonly parent?: string | null;
  readonly state?: 'draft' | 'active';
  readonly status?: 'on_track' | 'at_risk' | 'off_track';
  readonly approval?: 'not_required' | 'submitted';
  readonly updatedAt?: string;
  readonly unit?: string | null;
}

async function objective(spec: ObjectiveSpec): Promise<string> {
  const id = uuid();
  await env.DB.prepare(
    `INSERT INTO ws_objective (id, level, org_unit_id, owner_person_id, parent_objective_id, title, period_key, period_from, period_to, state, status,
       approval_state, created_by_person_id, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 'A goal', '2026-Q4', '2026-10-01', '2026-12-31', ?6, ?7, ?8, ?4, ?9, ?10)`,
  )
    .bind(id, spec.level ?? 'individual', spec.unit ?? null, spec.owner, spec.parent ?? null, spec.state ?? 'active', spec.status ?? 'on_track', spec.approval ?? 'not_required', T, spec.updatedAt ?? NOW)
    .run();
  return id;
}

async function target(subject: string, spec: { direction?: string; aggregation?: string; value: number; from: string; to: string; entries?: readonly [string, number][] }): Promise<void> {
  const id = uuid();
  await env.DB.prepare(
    `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to, target_value,
       set_by_person_id, created_at, updated_at) VALUES (?1, ?2, 'Leads', 'number', ?3, ?4, 'daily', 'Q4', ?5, ?6, ?7, ?2, ?8, ?8)`,
  )
    .bind(id, subject, spec.direction ?? 'higher', spec.aggregation ?? 'sum', spec.from, spec.to, spec.value, T)
    .run();
  for (const [on, value] of spec.entries ?? []) {
    await env.DB.prepare(`INSERT INTO ws_target_entry (id, target_id, entry_on, value, entered_by_person_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`)
      .bind(uuid(), id, on, value, subject, T)
      .run();
  }
}

async function meeting(organizer: string, participant: string, on: string, state = 'completed'): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO ws_meeting (id, organizer_person_id, participant_person_id, scheduled_on, state, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
  )
    .bind(uuid(), organizer, participant, on, state, T)
    .run();
}

/**
 * A request as the feedback module writes it; `given` is feedback nobody asked for: named, released, its author the one
 * reviewer, with the note's question and, when its author shared it with the subject's manager, the marker question.
 */
async function feedback(
  subject: string,
  by: string,
  anonymity: 'anonymous' | 'named',
  reviewers: readonly [string, 'submitted' | 'pending', string?][],
  when = NOW,
  kind: 'request' | 'given' = 'request',
  shared = false,
): Promise<void> {
  const requestId = uuid();
  const questions =
    kind === 'given'
      ? [{ id: 'note', kind: 'text', text: 'Feedback', required: true }, ...(shared ? [{ id: 'shared_with_manager', kind: 'text', text: 'Shared with the manager', required: false }] : [])]
      : [];
  await env.DB.prepare(
    `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, anonymity, state, released_at, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?6, 'Feedback about a person', ?9, ?4, ?7, ?8, ?5, ?5)`,
  )
    .bind(requestId, subject, by, anonymity, when, kind, kind === 'given' ? 'released' : 'open', kind === 'given' ? when : null, JSON.stringify(questions))
    .run();
  const ctx = await org.ctx(by);
  for (const [reviewer, state, relationship] of reviewers) {
    const id = uuid();
    const answers = state === 'submitted' ? await seal(ctx, JSON.stringify([{ questionId: 'q', rating: 3, text: SECRET }]), { table: 'ws_feedback_reviewer', column: 'answers_ct', rowId: id }) : null;
    await env.DB.prepare(
      `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
    )
      .bind(id, requestId, reviewer, relationship ?? 'peer', state, answers, state === 'submitted' ? NOW : null, when)
      .run();
  }
}

async function review(cycleId: string, subject: string, manager: string | null, when: { self?: boolean; manager?: boolean; published?: boolean }): Promise<void> {
  const id = uuid();
  const ctx = await org.ctx(subject);
  const selfCt = when.self === true ? await seal(ctx, SECRET, { table: 'ws_review', column: 'self_ct', rowId: id }) : null;
  await env.DB.prepare(
    `INSERT INTO ws_review (id, cycle_id, subject_person_id, manager_person_id, self_ct, self_submitted_at, manager_submitted_at, published_at, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`,
  )
    .bind(id, cycleId, subject, manager, selfCt, when.self === true ? NOW : null, when.manager === true ? NOW : null, when.published === true ? NOW : null, T)
    .run();
}

let companyGoal = '';
let cycle = '';

describe('the figures of a seeded organisation', () => {
  beforeAll(async () => {
    companyGoal = await objective({ owner: org.head.id, level: 'company' });
    // Report A1: one goal aligned under the company goal, one that has had no update for 15 days (at risk), one just inside the 14 days.
    await objective({ owner: org.reportA1.id, parent: companyGoal, status: 'on_track' });
    await objective({ owner: org.reportA1.id, status: 'at_risk', updatedAt: addMs(NOW, -15 * DAY) });
    await objective({ owner: org.reportA1.id, status: 'on_track', updatedAt: addMs(NOW, -14 * DAY) });
    // Report A2: an off-track goal, a goal under a goal that is under the company goal, and a draft waiting for approval.
    const child = await objective({ owner: org.reportA2.id, parent: companyGoal });
    await objective({ owner: org.reportA2.id, parent: child, status: 'off_track' });
    await objective({ owner: org.reportA2.id, state: 'draft', approval: 'submitted' });
    // Report B1: a goal nobody in team A may see.
    await objective({ owner: org.reportB1.id, status: 'off_track' });

    // Targets: A1 is far behind a sum target (10 of 100, 69 days of 92 gone); A2 is on a level target.
    await target(org.reportA1.id, { value: 100_000, from: '2026-10-01', to: '2026-12-31', entries: [['2026-11-01', 10_000]] });
    await target(org.reportA2.id, { aggregation: 'latest', value: 50_000, from: '2026-10-01', to: '2026-12-31', entries: [['2026-12-01', 50_000]] });
    await target(org.reportB1.id, { value: 1_000, from: '2026-10-01', to: '2026-12-31' });
    // A target of last quarter is nobody's figure today.
    await target(org.reportA1.id, { value: 1_000, from: '2026-07-01', to: '2026-09-30' });

    // One-on-ones: A1 held one 29 days ago (in the window) and one 30 days ago (out of it); A2 only one 31 days ago; a cancelled one counts for nothing.
    await meeting(org.managerA.id, org.reportA1.id, addDays(TODAY, -29));
    await meeting(org.managerA.id, org.reportA1.id, addDays(TODAY, -30));
    await meeting(org.managerA.id, org.reportA2.id, addDays(TODAY, -31));
    await meeting(org.managerA.id, org.reportA2.id, TODAY, 'cancelled');
    await meeting(org.managerB.id, org.reportB1.id, addDays(TODAY, -1));

    // Feedback about A1: a named answer from A2, one pending, one that A1 wrote about themself. About A2: an anonymous answer from A1.
    await feedback(org.reportA1.id, org.managerA.id, 'named', [
      [org.reportA2.id, 'submitted'],
      [org.managerA.id, 'pending', 'manager'],
      [org.reportA1.id, 'submitted', 'self'],
    ]);
    await feedback(org.reportA2.id, org.managerA.id, 'anonymous', [[org.reportA1.id, 'submitted']]);
    // Feedback A2 gave about A1 without being asked, and shared with A1's manager: named, and counted as given and as
    // received by the manager chain, but never as asked or pending.
    await feedback(org.reportA1.id, org.reportA2.id, 'named', [[org.reportA2.id, 'submitted', 'peer']], NOW, 'given', true);
    // An old request is outside the 90 days.
    await feedback(org.reportA1.id, org.managerA.id, 'named', [[org.reportA2.id, 'submitted']], addMs(NOW, -100 * DAY));

    cycle = uuid();
    await env.DB.prepare(
      `INSERT INTO ws_review_cycle (id, name, period_from, period_to, grade_scale_json, questions_json, state, created_by_person_id, created_at, updated_at)
       VALUES (?1, 'Second half 2026', '2026-07-01', '2026-12-31', '[]', '[]', 'manager_review', ?2, ?3, ?3)`,
    )
      .bind(cycle, org.admin.id, T)
      .run();
    await review(cycle, org.reportA1.id, org.managerA.id, { self: true });
    await review(cycle, org.reportA2.id, org.managerA.id, {});
    await review(cycle, org.reportB1.id, org.managerB.id, { self: true, manager: true });
  });

  it("adds a manager's team up, with the day boundaries where the figures say", async () => {
    const got = await overview(org.managerA);
    expect(names(got)).toEqual(['Report A1', 'Report A2']);
    expect(got.goals).toMatchObject({ active: 5, onTrack: 3, atRisk: 1, offTrack: 1, stale: 1, aligned: 3, awaitingApproval: 1, alignedPercent: 60 });
    const a1 = row(got, 'Report A1');
    expect(a1).toMatchObject({ goals: 3, goalsAtRisk: 1, goalsStale: 1, goalsAligned: 1, alignedPercent: 33, targets: 1, targetsBehind: 1, targetAchievement: 10 });
    const a2 = row(got, 'Report A2');
    expect(a2).toMatchObject({ goals: 2, goalsOffTrack: 1, goalsAligned: 2, alignedPercent: 100, goalsAwaitingApproval: 1, targets: 1, targetsBehind: 0, targetAchievement: 100 });
    expect(got.targets).toMatchObject({ count: 2, behind: 1, averageAchievement: 55 });
    expect(got.targets.averageElapsed).toBeGreaterThanOrEqual(0); // the mean share of the periods gone, for the figure's colour

    expect(a1).toMatchObject({ oneOnOnesHeld: 1, lastOneOnOneOn: addDays(TODAY, -29) });
    expect(a2).toMatchObject({ oneOnOnesHeld: 0, lastOneOnOneOn: addDays(TODAY, -31) });
    expect(got.oneOnOnes).toMatchObject({ held: 1, previousHeld: 2, peopleWithNone: 1 });
    expect(got.oneOnOnes.weekly.at(-1)).toBe(0);
    expect(got.oneOnOnes.weekly.reduce((a, b) => a + b, 0)).toBe(3); // 31 days ago is inside the 8 weeks, a cancelled one is not

    expect(a1).toMatchObject({ feedbackReceived: 2, feedbackResponded: 1, feedbackPending: 1, feedbackGiven: 0 });
    expect(a2).toMatchObject({ feedbackReceived: 1, feedbackResponded: 1, feedbackPending: 0, feedbackGiven: 2 });
    expect(got.feedback).toEqual({ asked: 3, responded: 2, responseRate: 67 });

    expect(got.reviews.cycle).toMatchObject({ name: 'Second half 2026', state: 'manager_review' });
    expect(a1.reviewStage).toBe('awaiting_manager');
    expect(a2.reviewStage).toBe('awaiting_self');
    expect(got.reviews).toMatchObject({ total: 2, awaitingSelf: 1, awaitingManager: 1, inCalibration: 0, managerDonePercent: 0 });
  });

  it("counts an anonymous reviewer in nobody's \"given\", and an old request in nobody's figures", async () => {
    const got = await overview(org.head);
    // A1 answered one anonymous request and one about themself: neither is feedback given by name. A2's named answer and the one A2 gave unasked count; A2's older one, on a request made 100 days ago, does not.
    expect(row(got, 'Report A1').feedbackGiven).toBe(0);
    expect(row(got, 'Report A2').feedbackGiven).toBe(2);
  });

  it('counts given feedback only for the manager chain it was shared with: an admin outside the chain cannot open it, so does not count it', async () => {
    const got = await overview(org.admin);
    expect(row(got, 'Report A1')).toMatchObject({ feedbackReceived: 1, feedbackGiven: 0 });
    expect(row(got, 'Report A2')).toMatchObject({ feedbackReceived: 1, feedbackGiven: 1 });
  });

  it('agrees with itself: a total is the sum of the rows behind it', async () => {
    for (const who of [org.admin, org.head, org.managerA, org.managerB]) {
      const got = await overview(who);
      const sum = (pick: (i: WsInsightsOverview['items'][number]) => number) => got.items.reduce((total, item) => total + pick(item), 0);
      expect(got.goals.active).toBe(sum((i) => i.goals));
      expect(got.goals.stale).toBe(sum((i) => i.goalsStale));
      expect(got.targets.behind).toBe(sum((i) => i.targetsBehind));
      expect(got.oneOnOnes.peopleWithNone).toBe(got.items.filter((i) => i.oneOnOnesHeld === 0).length);
      expect(got.reviews.total).toBe(got.items.filter((i) => i.reviewStage !== null).length);
    }
  });

  it("shows an admin everyone, narrows by department, and never lets a manager's filter widen their reach", async () => {
    const all = await overview(org.admin);
    expect(all.goals.active).toBe(7); // 1 company + 3 + 2 + 1 (the draft is not active)
    const b = await overview(org.admin, org.departments.b);
    expect(names(b)).toEqual(['Manager B', 'Report B1']);
    expect(b.departmentId).toBe(org.departments.b);
    expect(b.goals.active).toBe(1);
    const widened = await overview(org.managerA, org.departments.b);
    expect(widened.items).toEqual([]);
    expect(widened.people).toBe(0);
    expect(widened.goals.active).toBe(0);
    expect(widened.departments.map((d) => d.name)).toEqual(['Department A']);
  });
});

describe('a stranger is refused each kind of private data', () => {
  it('keeps team A out of Manager B\'s answer: goals, targets, one-on-ones, feedback and reviews', async () => {
    const got = await overview(org.managerB);
    expect(names(got)).toEqual(['Report B1']);
    expect(got.goals).toMatchObject({ active: 1, offTrack: 1, aligned: 0, awaitingApproval: 0 });
    expect(got.targets.count).toBe(1);
    expect(got.oneOnOnes).toMatchObject({ held: 1, previousHeld: 0, peopleWithNone: 0 });
    expect(got.feedback).toEqual({ asked: 0, responded: 0, responseRate: null });
    expect(got.reviews).toMatchObject({ total: 1, inCalibration: 1, managerDonePercent: 100 });
    expect(got.departments.map((d) => d.name)).toEqual(['Department B']);
    // nothing of team A, by any name or id
    const text = JSON.stringify(got);
    for (const person of [org.reportA1, org.reportA2, org.managerA, org.head, org.admin]) expect(text).not.toContain(person.id);
  });

  it('refuses a report with no reports, and a person who left, with the answer for a missing page', async () => {
    await expect(overview(org.reportB1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const left = await addPerson('Report A3', { status: 'exited', managerId: org.managerA.id });
    await expect(overview(left)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // someone who left is not in a manager's team
    expect(names(await overview(org.managerA))).toEqual(['Report A1', 'Report A2']);
  });

  it('refuses a manager whose only reports are not people any more', async () => {
    const lead = await addPerson('Tech Manager C', { managerId: org.head.id });
    await addPerson('Report C1', { status: 'exited', managerId: lead.id });
    await expect(overview(lead)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('never carries sealed text, a title or a ciphertext, for an admin, a manager or a viewing admin', async () => {
    const viewing = { ...(await org.ctx(org.managerA)), viewAs: { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } };
    const viewed = await call<WsInsightsOverview>(insightsEndpoints, 'API-350', viewing);
    expect(names(viewed)).toEqual(['Report A1', 'Report A2']);
    for (const answer of [await overview(org.admin), await overview(org.managerA), viewed]) {
      const text = JSON.stringify(answer);
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain('v1.');
      expect(text).not.toContain('A goal');
    }
  });

  it('refuses a department id that is not a uuid, before any read', async () => {
    await expect(call(insightsEndpoints, 'API-350', await org.ctx(org.admin), { query: { department: 'not-an-id' } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('feedback and reviews the other modules keep from someone are kept from them here too', () => {
  let lead: Awaited<ReturnType<typeof addPerson>>;
  let d1: Awaited<ReturnType<typeof addPerson>>;
  let d2: Awaited<ReturnType<typeof addPerson>>;
  let adminB: Awaited<ReturnType<typeof addPerson>>;

  beforeAll(async () => {
    lead = await addPerson('Tech Manager D', { managerId: org.head.id });
    d1 = await addPerson('Report D1', { managerId: lead.id });
    d2 = await addPerson('Report D2', { managerId: lead.id });
    adminB = await addPerson('HR Admin B', { managerId: lead.id, admin: true });
    // D1 wrote to D2 without being asked, and kept it between the two of them; D2 wrote to D1 and shared it with D1's manager.
    await feedback(d2.id, d1.id, 'named', [[d1.id, 'submitted', 'peer']], NOW, 'given', false);
    await feedback(d1.id, d2.id, 'named', [[d2.id, 'submitted', 'peer']], NOW, 'given', true);
    // An anonymous request about HR Admin B: D1 has answered, D2 has not. HR Admin B's manager review is in.
    await feedback(adminB.id, lead.id, 'anonymous', [
      [d1.id, 'submitted'],
      [d2.id, 'pending'],
    ]);
    // A named request about HR Admin B, not released: D2 has answered it. Who answered is kept from its subject until then.
    await feedback(adminB.id, lead.id, 'named', [[d2.id, 'submitted']]);
    await review(cycle, adminB.id, lead.id, { self: true, manager: true });
  });

  it("never counts given feedback its author kept from the manager, in the subject's \"received\" or the author's \"given\"", async () => {
    for (const who of [lead, org.head]) {
      const got = await overview(who);
      expect(row(got, 'Report D1')).toMatchObject({ feedbackReceived: 1, feedbackGiven: 0 });
      // D2: the note shared with D1's manager, and a named answer about HR Admin B; D1's private note to D2 is in neither row
      expect(row(got, 'Report D2')).toMatchObject({ feedbackReceived: 0, feedbackGiven: 2 });
    }
  });

  it("shows a manager how a report's anonymous request and review are going", async () => {
    const got = await overview(lead);
    expect(row(got, 'HR Admin B')).toMatchObject({ feedbackPending: 1, feedbackResponded: 2, feedbackReceived: 2, reviewStage: 'in_calibration' });
    expect(row(got, 'Report D2').feedbackGiven).toBe(2); // the shared note to D1 and the named answer about HR Admin B
  });

  it('never shows an admin the progress of feedback or the review about themself, nor who has answered about them', async () => {
    const got = await overview(adminB);
    expect(row(got, 'HR Admin B')).toMatchObject({ feedbackPending: 0, feedbackResponded: 0, feedbackReceived: 0, reviewStage: null });
    // D2's answer about HR Admin B is not in D2's "given" for HR Admin B; D2's shared note to D1 is not theirs to open either
    expect(row(got, 'Report D2').feedbackGiven).toBe(0);
  });

  it('never shows an admin viewing as their own manager the feedback or the review about themself', async () => {
    const viewing = { ...(await org.ctx(lead)), viewAs: { adminPersonId: adminB.id, adminPersonRef: adminB.ref, adminDisplayName: 'HR Admin B', startedAt: NOW, expiresAt: NOW } };
    const got = await call<WsInsightsOverview>(insightsEndpoints, 'API-350', viewing);
    expect(row(got, 'HR Admin B')).toMatchObject({ feedbackPending: 0, feedbackResponded: 0, feedbackReceived: 0, reviewStage: null });
    expect(got.reviews.inCalibration).toBe(0);
    // the rest of the team is as the manager sees it
    expect(row(got, 'Report D1')).toMatchObject({ feedbackReceived: 1, feedbackGiven: 0 });
    // and the viewing admin cannot tell from D2's "given" that D2 has answered about them: only D2's shared note counts
    expect(row(got, 'Report D2').feedbackGiven).toBe(1);
  });
});
