// A review write that matches nothing leaves no history behind. Each case lets a rival request move the cycle, or repeat the
// same action, after the victim has read the review and before it writes (withRivalBeforeWrite), so the victim's UPDATE, which
// repeats the state it expects, matches no row. The answer is the one the endpoint always gave; the audit event and the
// change-log line are not made, and nothing else of the victim's batch lands either. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../core/testkit.ts';
import { reviewsEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(reviewsEndpoints, id, await org.ctx(who), input);
const victim = async (who: TestPerson, rival: () => Promise<unknown>) => withRivalBeforeWrite(await org.ctx(who), rival);
const advance = (cycle: string, from: string) => () => run(org.admin, 'API-289', { params: { id: cycle }, body: { from } });
const NEW_CYCLE = {
  name: 'Half year review',
  periodFrom: '2026-07-01',
  periodTo: '2026-12-31',
  selfDueOn: '2026-12-20',
  managerDueOn: '2027-01-10',
  scope: 'everyone',
  departmentIds: [] as string[],
};
/** A cycle moved on to `state`, by the states' order. */
async function cycleIn(state: 'draft' | 'self_review' | 'manager_review' | 'calibration' | 'published'): Promise<string> {
  const id = (await run<{ id: string }>(org.admin, 'API-288', { body: NEW_CYCLE })).id;
  const order = ['draft', 'self_review', 'manager_review', 'calibration', 'published'];
  for (let step = 0; step < order.indexOf(state); step++) await advance(id, order[step] as string)();
  return id;
}
const reviewOf = async (cycle: string, who: TestPerson): Promise<string> => (await rows<{ id: string }>('SELECT id FROM ws_review WHERE cycle_id = ?1 AND subject_person_id = ?2', cycle, who.id))[0]!.id;
const eventsOf = async (id: string): Promise<number> => (await rows<{ resource_ids_json: string }>(`SELECT resource_ids_json FROM audit_event WHERE action IN ('review.write', 'review.publish')`)).filter((e) => e.resource_ids_json.includes(id)).length;
const linesOf = async (id: string, action: string): Promise<number> => (await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = ?2`, id, action)).length;
const SELF = [{ questionId: 'achievements', rating: null, text: 'Shipped the onboarding rewrite.' }];

describe('a self review saved after the cycle moved on', () => {
  it('answers as before and leaves no event', async () => {
    const cycle = await cycleIn('self_review');
    const review = await reviewOf(cycle, org.reportA1);
    const ctx = await victim(org.reportA1, advance(cycle, 'self_review'));
    await expect(call(reviewsEndpoints, 'API-283', ctx, { params: { id: review }, body: { answers: SELF, suggestedGrade: 'meets', submit: false } })).resolves.toMatchObject({ id: review });
    expect(await eventsOf(review)).toBe(0);
    expect(await rows(`SELECT self_ct FROM ws_review WHERE id = ?1`, review)).toEqual([{ self_ct: null }]);
  });
});

describe('an assessment saved after the cycle moved on', () => {
  it('answers as before and leaves no event', async () => {
    const cycle = await cycleIn('manager_review');
    const review = await reviewOf(cycle, org.reportA1);
    const ctx = await victim(org.managerA, advance(cycle, 'manager_review'));
    const body = { comments: 'Steady quarter.', proposedGrade: null, proposedPotential: null, promotionRecommended: false, promotionNote: '', submit: false };
    await expect(call(reviewsEndpoints, 'API-284', ctx, { params: { id: review }, body })).resolves.toMatchObject({ id: review });
    expect(await eventsOf(review)).toBe(0);
  });
});

describe('a final grade set after the cycle was published', () => {
  it('answers as before and leaves no event', async () => {
    const cycle = await cycleIn('calibration');
    const review = await reviewOf(cycle, org.reportA2);
    // publishing needs one graded review: grade another person's first
    await run(org.admin, 'API-285', { params: { id: await reviewOf(cycle, org.reportB1) }, body: { finalGrade: 'meets', finalPotential: 'medium', note: '' } });
    const ctx = await victim(org.admin, advance(cycle, 'calibration'));
    await expect(call(reviewsEndpoints, 'API-285', ctx, { params: { id: review }, body: { finalGrade: 'exceeds', finalPotential: 'high', note: '' } })).resolves.toMatchObject({ id: review });
    expect(await eventsOf(review)).toBe(0);
    expect(await rows(`SELECT final_grade FROM ws_review WHERE id = ?1`, review)).toEqual([{ final_grade: null }]);
  });
});

describe('an acknowledgement repeated at the same moment', () => {
  it('answers as before and leaves one event', async () => {
    const cycle = await cycleIn('calibration');
    const review = await reviewOf(cycle, org.reportA1);
    await run(org.admin, 'API-285', { params: { id: review }, body: { finalGrade: 'meets', finalPotential: 'medium', note: '' } });
    await advance(cycle, 'calibration')();
    const acknowledge = () => run(org.reportA1, 'API-286', { params: { id: review }, body: { comment: '' } });
    const ctx = await victim(org.reportA1, acknowledge);
    await expect(call(reviewsEndpoints, 'API-286', ctx, { params: { id: review }, body: { comment: '' } })).resolves.toMatchObject({ id: review });
    const acknowledged = (await rows<{ resource_ids_json: string; details_json: string }>(`SELECT resource_ids_json, details_json FROM audit_event WHERE action = 'review.write'`)).filter(
      (e) => e.resource_ids_json.includes(review) && e.details_json.includes('acknowledged_at'),
    );
    expect(acknowledged).toHaveLength(1);
  });
});

describe('a cycle advanced twice at the same moment', () => {
  it('moves once, with one line and one event, and the second changes nothing else', async () => {
    const cycle = await cycleIn('draft');
    // the rival starts the cycle; the victim, which read it in draft, then writes
    const ctx = await victim(org.admin, advance(cycle, 'draft'));
    await expect(call(reviewsEndpoints, 'API-289', ctx, { params: { id: cycle }, body: { from: 'draft' } })).resolves.toMatchObject({ id: cycle, state: 'self_review' });
    expect(await rows(`SELECT state FROM ws_review_cycle WHERE id = ?1`, cycle)).toEqual([{ state: 'self_review' }]);
    expect(await linesOf(cycle, 'advanced')).toBe(1);
    expect(await eventsOf(cycle)).toBe(2); // the cycle's creation, and the one advance
  });
});
