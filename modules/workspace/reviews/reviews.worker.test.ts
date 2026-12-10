// Performance reviews on a database as production starts (migrations only): a cycle from its making to the acknowledged
// grade, then what a stranger, the person, the manager above the recorded one and an admin may and may not read or do.
// Every person is synthetic, named by role.
import { beforeAll, describe, expect, it } from 'vitest';
import type {
  WsReviewCalibration,
  WsReviewCycleDetail,
  WsReviewCycles,
  WsReviewDetail,
  WsReviewMine,
  WsReviewSettings,
  WsReviewTeam,
} from '@pms/contracts/api';
import { sealJson } from '../core/seal.ts';
import { addPerson, call, createTestOrg, NOW, rows, type TestOrg, type TestPerson, TODAY } from '../core/testkit.ts';
import { reviewsEndpoints } from './endpoints.ts';

let org: TestOrg;

const go = <T>(id: string, who: TestPerson, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  org.ctx(who).then((ctx) => call<T>(reviewsEndpoints, id, ctx, input));
const code = (promise: Promise<unknown>) => expect(promise).rejects.toMatchObject({ code: expect.any(String) as unknown });
const refused = (promise: Promise<unknown>, expected: 'NOT_FOUND' | 'FORBIDDEN' | 'VALIDATION_FAILED' | 'CONFLICT_STATE') =>
  expect(promise).rejects.toMatchObject({ code: expected });

const CYCLE = {
  name: 'Half year review',
  periodFrom: '2026-07-01',
  periodTo: '2026-12-31',
  selfDueOn: '2026-12-20',
  managerDueOn: '2027-01-10',
  scope: 'everyone',
  departmentIds: [] as string[],
};

const detail = (id: string, who: TestPerson) => go<WsReviewDetail>('API-282', who, { params: { id } });
const advance = (cycleId: string, who: TestPerson, from: string) => go<{ state: string; published: number }>('API-289', who, { params: { id: cycleId }, body: { from } });
const reviewOf = async (cycleId: string, who: TestPerson): Promise<string> => {
  const found = await rows<{ id: string }>('SELECT id FROM ws_review WHERE cycle_id = ?1 AND subject_person_id = ?2', cycleId, who.id);
  const id = found[0]?.id;
  if (id === undefined) throw new Error('no review');
  return id;
};
const SELF_ANSWERS = [
  { questionId: 'achievements', rating: null, text: 'Shipped the onboarding rewrite.' },
  { questionId: 'challenges', rating: null, text: 'Two outages taught me to test rollbacks.' },
  { questionId: 'growth', rating: null, text: null },
];

let cycleId: string;
let a1: string; // Report A1's review
let a2: string;
let b1: string;
let mgrA: string;
let adminReview: string;

beforeAll(async () => {
  org = await createTestOrg();
});

describe('an empty workspace', () => {
  it('has the default grade scale and no cycles, and nothing to show a person or a manager', async () => {
    expect((await go<WsReviewCycles>('API-287', org.admin)).items).toEqual([]);
    const settings = await go<WsReviewSettings>('API-292', org.admin);
    expect(settings.gradeScale.map((g) => g.key)).toEqual(['outstanding', 'exceeds', 'meets', 'partially_meets', 'needs_improvement']);
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items).toEqual([]);
    expect(await go<WsReviewTeam>('API-281', org.managerA)).toEqual({ cycles: [], cycle: null, items: [] });
  });

  it('keeps the admin pages to admins', async () => {
    await refused(go('API-287', org.managerA), 'FORBIDDEN');
    await refused(go('API-292', org.reportA1), 'FORBIDDEN');
    await refused(go('API-295', org.managerA), 'FORBIDDEN');
    await refused(go('API-288', org.managerA, { body: CYCLE }), 'FORBIDDEN');
    await refused(go('API-293', org.managerA, { body: { gradeScale: (await go<WsReviewSettings>('API-292', org.admin)).gradeScale } }), 'FORBIDDEN');
  });

  it('offers the departments with their people for the new-cycle form', async () => {
    const options = await go<{ departments: { name: string; people: number }[]; everyone: number }>('API-295', org.admin);
    expect(options.departments.map((d) => [d.name, d.people])).toEqual([
      ['Department A', 4],
      ['Department B', 2],
    ]);
    expect(options.everyone).toBe(7);
  });
});

describe('making a cycle', () => {
  it('refuses a cycle whose dates or people make no sense, naming the fields', async () => {
    await refused(go('API-288', org.admin, { body: { ...CYCLE, periodTo: '2026-06-30' } }), 'VALIDATION_FAILED');
    await refused(go('API-288', org.admin, { body: { ...CYCLE, managerDueOn: '2026-12-01' } }), 'VALIDATION_FAILED');
    await refused(go('API-288', org.admin, { body: { ...CYCLE, scope: 'departments', departmentIds: [] } }), 'VALIDATION_FAILED');
    await refused(go('API-288', org.admin, { body: { ...CYCLE, scope: 'departments', departmentIds: ['6f1d2e3c-4b5a-4968-8776-655443322110'] } }), 'VALIDATION_FAILED');
    expect(await rows('SELECT id FROM ws_review_cycle')).toEqual([]);
  });

  it('makes a draft cycle with one review for every active person and the manager each has now', async () => {
    cycleId = (await go<{ id: string }>('API-288', org.admin, { body: CYCLE })).id;
    const made = await rows<{ state: string; grade_scale_json: string; questions_json: string }>('SELECT state, grade_scale_json, questions_json FROM ws_review_cycle WHERE id = ?1', cycleId);
    expect(made[0]?.state).toBe('draft');
    expect(JSON.parse(made[0]?.grade_scale_json ?? '[]')).toHaveLength(5);
    expect((JSON.parse(made[0]?.questions_json ?? '[]') as { id: string }[]).map((q) => q.id)).toEqual(['achievements', 'challenges', 'growth']);
    expect(await rows('SELECT id FROM ws_review WHERE cycle_id = ?1', cycleId)).toHaveLength(7);
    a1 = await reviewOf(cycleId, org.reportA1);
    a2 = await reviewOf(cycleId, org.reportA2);
    b1 = await reviewOf(cycleId, org.reportB1);
    mgrA = await reviewOf(cycleId, org.managerA);
    adminReview = await reviewOf(cycleId, org.admin);
    const recorded = await rows<{ manager_person_id: string | null }>('SELECT manager_person_id FROM ws_review WHERE id = ?1', a1);
    expect(recorded[0]?.manager_person_id).toBe(org.managerA.id);
    expect((await rows<{ manager_person_id: string | null }>('SELECT manager_person_id FROM ws_review WHERE id = ?1', adminReview))[0]?.manager_person_id).toBeNull();
    const audits = await rows<{ action: string; details_json: string | null }>(`SELECT action, details_json FROM audit_event WHERE action = 'review.write'`);
    expect(audits.length).toBeGreaterThan(0);
    expect(audits.map((a) => a.details_json ?? '').join('')).not.toContain('Half year'); // names of fields, never content
  });

  it('hides a cycle in draft from everyone but an admin', async () => {
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items).toEqual([]);
    await refused(detail(a1, org.reportA1), 'NOT_FOUND');
    await refused(detail(a1, org.managerA), 'NOT_FOUND');
    expect((await go<WsReviewTeam>('API-281', org.managerA)).items).toEqual([]);
    expect((await go<WsReviewCycles>('API-287', org.admin)).items[0]?.counts.total).toBe(7);
  });

  it('can be made for chosen departments only', async () => {
    const options = await go<{ departments: { id: string; name: string }[] }>('API-295', org.admin);
    const b = options.departments.find((d) => d.name === 'Department B');
    const made = await go<{ id: string }>('API-288', org.admin, { body: { ...CYCLE, name: 'Department B only', scope: 'departments', departmentIds: [b?.id] } });
    const people = await rows<{ subject_person_id: string }>('SELECT subject_person_id FROM ws_review WHERE cycle_id = ?1', made.id);
    expect(people.map((p) => p.subject_person_id).sort()).toEqual([org.managerB.id, org.reportB1.id].sort());
  });
});

describe('moving a cycle on', () => {
  it('starts only from the state the admin saw, and only for an admin', async () => {
    await refused(advance(cycleId, org.admin, 'self_review'), 'CONFLICT_STATE');
    await refused(advance(cycleId, org.managerA, 'draft'), 'NOT_FOUND');
    await refused(advance(cycleId, org.reportB1, 'draft'), 'NOT_FOUND');
    expect((await advance(cycleId, org.admin, 'draft')).state).toBe('self_review');
    await refused(advance(cycleId, org.admin, 'draft'), 'CONFLICT_STATE');
  });

  it('shows each person their review now, due on the cycle date', async () => {
    const mine = await go<WsReviewMine>('API-280', org.reportA1);
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({ id: a1, next: 'write_self', selfDueOn: '2026-12-20', finalGrade: null, publishedAt: null });
    expect(mine.items[0]?.cycle.state).toBe('self_review');
  });
});

describe('the self review', () => {
  it('is the person\'s to write, as a draft and then as a submit that needs every required answer', async () => {
    const before = await detail(a1, org.reportA1);
    expect(before.can).toEqual({ writeSelf: true, writeManager: false, calibrate: false, acknowledge: false });
    expect(before.self).toBeNull();
    expect(before.cycle.questions).toHaveLength(3);

    await go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: [SELF_ANSWERS[0]], suggestedGrade: 'meets', submit: false } });
    const draft = await detail(a1, org.reportA1);
    expect(draft.self?.submittedAt).toBeNull();
    expect(draft.self?.answers.find((a) => a.questionId === 'achievements')?.text).toBe('Shipped the onboarding rewrite.');
    expect(draft.self?.suggestedGrade).toBe('meets');

    await refused(go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: [SELF_ANSWERS[0]], suggestedGrade: 'meets', submit: true } }), 'VALIDATION_FAILED');
    await refused(go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: SELF_ANSWERS, suggestedGrade: null, submit: true } }), 'VALIDATION_FAILED');
    await refused(go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: SELF_ANSWERS, suggestedGrade: 'legendary', submit: true } }), 'VALIDATION_FAILED');
    await refused(go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: [{ questionId: 'nope', rating: null, text: 'x' }], suggestedGrade: 'meets', submit: false } }), 'VALIDATION_FAILED');

    await go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: SELF_ANSWERS, suggestedGrade: 'exceeds', submit: true } });
    const done = await detail(a1, org.reportA1);
    expect(done.self?.submittedAt).toBe(NOW);
    expect(done.can.writeSelf).toBe(false);
    await refused(go('API-283', org.reportA1, { params: { id: a1 }, body: { answers: SELF_ANSWERS, suggestedGrade: 'meets', submit: false } }), 'CONFLICT_STATE');
  });

  it('is sealed in the database, never plain', async () => {
    const stored = await rows<{ self_ct: string }>('SELECT self_ct FROM ws_review WHERE id = ?1', a1);
    expect(stored[0]?.self_ct.startsWith('v1.')).toBe(true);
    expect(stored[0]?.self_ct).not.toContain('onboarding');
  });

  it('is read by the manager and those above them once submitted, but a draft is the person\'s alone', async () => {
    await go('API-283', org.reportA2, { params: { id: a2 }, body: { answers: [SELF_ANSWERS[1]], suggestedGrade: 'meets', submit: false } });
    expect((await detail(a2, org.reportA2)).self?.answers.length).toBe(3);
    for (const reader of [org.managerA, org.head, org.admin]) expect((await detail(a2, reader)).self).toBeNull();
    for (const reader of [org.managerA, org.head, org.admin]) {
      const seen = await detail(a1, reader);
      expect(seen.self?.suggestedGrade).toBe('exceeds');
      expect(seen.self?.answers.find((a) => a.questionId === 'challenges')?.text).toContain('outages');
    }
    expect((await detail(a1, org.managerA)).viewer).toEqual({ self: false, manager: true, recordedManager: true, admin: false });
    expect((await detail(a1, org.head)).viewer).toEqual({ self: false, manager: true, recordedManager: false, admin: false });
    expect((await detail(a1, org.admin)).viewer).toEqual({ self: false, manager: false, recordedManager: false, admin: true });
  });

  it('is held back from an admin who views as the person, while it is a draft', async () => {
    const ctx = { ...(await org.ctx(org.reportA2)), viewAs: { adminPersonId: org.admin.id, adminPersonRef: org.admin.ref, adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } };
    const seen = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', ctx, { params: { id: a2 } });
    expect(seen.self).toBeNull();
    expect(seen.viewer.self).toBe(true);
  });
});

describe('the manager review', () => {
  it('opens in its own state, for the recorded manager only', async () => {
    await refused(go('API-284', org.managerA, { params: { id: a1 }, body: { comments: 'x', proposedGrade: 'meets', proposedPotential: 'high', promotionRecommended: false, promotionNote: '', submit: false } }), 'CONFLICT_STATE');
    expect((await advance(cycleId, org.admin, 'self_review')).state).toBe('manager_review');
    expect((await detail(a1, org.managerA)).can.writeManager).toBe(true);
    expect((await go<WsReviewTeam>('API-281', org.managerA)).items.map((i) => [i.subject.displayName, i.canWrite, i.selfSubmitted])).toEqual([
      ['Report A1', true, true],
      ['Report A2', true, false],
    ]);
    expect((await go<WsReviewTeam>('API-281', org.head)).items.map((i) => [i.subject.displayName, i.direct, i.canWrite])).toEqual([
      ['Manager A', true, true],
      ['Manager B', true, true],
      ['Report A1', false, false],
      ['Report A2', false, false],
      ['Report B1', false, false],
    ]);
    // a draft keeps the manager's work but writes none of the columns the rest of the workspace reads
    const draft = { comments: 'Steady, careful work.', proposedGrade: 'exceeds', proposedPotential: 'high', promotionRecommended: true, promotionNote: 'Ready for the next level.', submit: false };
    await go('API-284', org.managerA, { params: { id: a1 }, body: draft });
    const plain = await rows<{ proposed_grade: string | null; proposed_potential: string | null; promotion_recommended: number; manager_submitted_at: string | null; promotion_note_ct: string | null }>(
      'SELECT proposed_grade, proposed_potential, promotion_recommended, manager_submitted_at, promotion_note_ct FROM ws_review WHERE id = ?1',
      a1,
    );
    expect(plain[0]).toEqual({ proposed_grade: null, proposed_potential: null, promotion_recommended: 0, manager_submitted_at: null, promotion_note_ct: null });
    const own = await detail(a1, org.managerA);
    expect(own.assessment).toEqual({ comments: 'Steady, careful work.', submittedAt: null });
    expect([own.proposedGrade, own.proposedPotential, own.promotion]).toEqual(['exceeds', 'high', { recommended: true, note: 'Ready for the next level.' }]);
    for (const other of [org.head, org.admin]) expect((await detail(a1, other)).assessment).toBeNull(); // a draft is its author's
  });

  it('is refused, with the fields named, until it has a comment, a grade, a potential and a note for a promotion', async () => {
    const body = { comments: '', proposedGrade: null, proposedPotential: null, promotionRecommended: true, promotionNote: '', submit: true };
    await refused(go('API-284', org.managerA, { params: { id: a1 }, body }), 'VALIDATION_FAILED');
    await refused(go('API-284', org.managerA, { params: { id: a1 }, body: { ...body, comments: 'ok', proposedGrade: 'meets', proposedPotential: 'low', promotionNote: '' } }), 'VALIDATION_FAILED');
    await refused(go('API-284', org.managerA, { params: { id: a1 }, body: { ...body, comments: 'ok', proposedGrade: 'bogus', proposedPotential: 'low', promotionNote: 'n' } }), 'VALIDATION_FAILED');
  });

  it('submits with a grade, a potential and a sealed promotion note, and then is final', async () => {
    const submit = { comments: 'Steady, careful work.', proposedGrade: 'exceeds', proposedPotential: 'high', promotionRecommended: true, promotionNote: 'Ready for the next level.', submit: true };
    await go('API-284', org.managerA, { params: { id: a1 }, body: submit });
    const stored = await rows<{ proposed_grade: string; proposed_potential: string; promotion_recommended: number; promotion_note_ct: string; manager_ct: string }>(
      'SELECT proposed_grade, proposed_potential, promotion_recommended, promotion_note_ct, manager_ct FROM ws_review WHERE id = ?1',
      a1,
    );
    expect(stored[0]).toMatchObject({ proposed_grade: 'exceeds', proposed_potential: 'high', promotion_recommended: 1 });
    expect(stored[0]?.promotion_note_ct.startsWith('v1.')).toBe(true);
    expect(stored[0]?.manager_ct.startsWith('v1.')).toBe(true);
    expect(`${stored[0]?.manager_ct}${stored[0]?.promotion_note_ct}`).not.toContain('careful');
    await refused(go('API-284', org.managerA, { params: { id: a1 }, body: submit }), 'CONFLICT_STATE');
    // Manager A for a second report, so calibration has a spread
    await go('API-284', org.managerA, { params: { id: a2 }, body: { comments: 'Needs more focus.', proposedGrade: 'partially_meets', proposedPotential: 'medium', promotionRecommended: false, promotionNote: '', submit: true } });
  });

  it('is read by the chain above, with the promotion, and never by the person', async () => {
    for (const reader of [org.managerA, org.head, org.admin]) {
      const seen = await detail(a1, reader);
      expect(seen.assessment?.comments).toBe('Steady, careful work.');
      expect([seen.proposedGrade, seen.proposedPotential]).toEqual(['exceeds', 'high']);
      expect(seen.promotion).toEqual({ recommended: true, note: 'Ready for the next level.' });
    }
    const person = await detail(a1, org.reportA1);
    expect(person.assessment).toBeNull();
    expect([person.proposedGrade, person.proposedPotential, person.finalGrade, person.finalPotential, person.promotion, person.calibrationNote]).toEqual([null, null, null, null, null, null]);
    expect(JSON.stringify(person)).not.toContain('careful');
    expect(JSON.stringify(person)).not.toContain('next level');
  });

  it('is written by the recorded manager only: the manager above them may read but not write', async () => {
    await refused(go('API-284', org.head, { params: { id: a2 }, body: { comments: 'x', proposedGrade: 'meets', proposedPotential: 'low', promotionRecommended: false, promotionNote: '', submit: false } }), 'FORBIDDEN');
    await refused(go('API-284', org.admin, { params: { id: a2 }, body: { comments: 'x', proposedGrade: 'meets', proposedPotential: 'low', promotionRecommended: false, promotionNote: '', submit: false } }), 'FORBIDDEN');
    await refused(go('API-284', org.reportA1, { params: { id: a1 }, body: { comments: 'x', proposedGrade: 'meets', proposedPotential: 'low', promotionRecommended: false, promotionNote: '', submit: false } }), 'FORBIDDEN');
  });

  it('lets the head, who has no manager of their own, and the other managers write theirs', async () => {
    await go('API-284', org.head, { params: { id: mgrA }, body: { comments: 'Leads the team well.', proposedGrade: 'meets', proposedPotential: 'medium', promotionRecommended: false, promotionNote: '', submit: true } });
    expect((await detail(mgrA, org.managerA)).assessment).toBeNull(); // Manager A is the person on this one, and it is not published
    expect((await detail(mgrA, org.head)).assessment?.comments).toBe('Leads the team well.');
  });
});

describe('strangers', () => {
  const body = {
    self: { answers: SELF_ANSWERS, suggestedGrade: 'meets', submit: false },
    manager: { comments: 'x', proposedGrade: 'meets', proposedPotential: 'low', promotionRecommended: false, promotionNote: '', submit: false },
    calibrate: { finalGrade: 'meets', finalPotential: 'low', note: '' },
    acknowledge: { comment: '' },
  };

  it.each([
    ['Report B1', () => org.reportB1],
    ['Manager B', () => org.managerB],
  ])('%s is told there is nothing there: no self text, manager text, grade, potential, promotion, note or comment', async (_name, who) => {
    const stranger = who();
    await refused(detail(a1, stranger), 'NOT_FOUND');
    await refused(go('API-283', stranger, { params: { id: a1 }, body: body.self }), 'NOT_FOUND');
    await refused(go('API-284', stranger, { params: { id: a1 }, body: body.manager }), 'NOT_FOUND');
    await refused(go('API-285', stranger, { params: { id: a1 }, body: body.calibrate }), 'NOT_FOUND');
    await refused(go('API-286', stranger, { params: { id: a1 }, body: body.acknowledge }), 'NOT_FOUND');
    await refused(go('API-294', stranger, { params: { id: cycleId } }), 'NOT_FOUND');
    await refused(go('API-290', stranger, { params: { id: cycleId } }), 'NOT_FOUND');
    await refused(go('API-291', stranger, { params: { id: cycleId }, body: { kind: 'self', reviewIds: [a1], dueOn: '2026-12-30' } }), 'NOT_FOUND');
    await refused(go('API-287', stranger), 'FORBIDDEN');
    // an id that does not exist is answered the same way
    await refused(detail('6f1d2e3c-4b5a-4968-8776-655443322110', stranger), 'NOT_FOUND');
    expect((await go<WsReviewTeam>('API-281', stranger)).items.map((i) => i.subject.displayName)).not.toContain('Report A1');
  });

  it('Manager B reads their own team\'s reviews and nothing of Manager A\'s', async () => {
    expect((await go<WsReviewTeam>('API-281', org.managerB)).items.map((i) => i.subject.displayName)).toEqual(['Report B1']);
    expect((await detail(b1, org.managerB)).viewer.recordedManager).toBe(true);
    await refused(detail(b1, org.managerA), 'NOT_FOUND');
  });

  it('a person cannot do what is another\'s: the manager\'s, the admin\'s', async () => {
    await refused(go('API-285', org.reportA1, { params: { id: a1 }, body: body.calibrate }), 'FORBIDDEN');
    await refused(go('API-285', org.managerA, { params: { id: a1 }, body: body.calibrate }), 'FORBIDDEN');
    await refused(go('API-286', org.managerA, { params: { id: a1 }, body: body.acknowledge }), 'FORBIDDEN');
    await refused(go('API-283', org.managerA, { params: { id: a1 }, body: body.self }), 'FORBIDDEN');
  });
});

describe('calibration', () => {
  it('opens in its own state, with every review, the grades proposed and a three-by-three grid', async () => {
    await refused(go('API-285', org.admin, { params: { id: a1 }, body: { finalGrade: 'meets', finalPotential: 'low', note: '' } }), 'CONFLICT_STATE');
    expect((await advance(cycleId, org.admin, 'manager_review')).state).toBe('calibration');
    const table = await go<WsReviewCalibration>('API-290', org.admin, { params: { id: cycleId } });
    expect(table.canCalibrate).toBe(true);
    expect(table.rows).toHaveLength(7);
    const first = table.rows.find((r) => r.id === a1);
    expect(first).toMatchObject({ proposedGrade: 'exceeds', proposedPotential: 'high', finalGrade: null, promotionRecommended: true, managerSubmitted: true, selfSubmitted: true });
    // three proposals (Report A1, Report A2, Manager A); the admin's own review is held back from every figure
    expect(table.rated).toBe(3);
    expect(table.distribution.map((d) => [d.key, d.proposed, d.final, d.current, d.expected])).toEqual([
      ['outstanding', 0, 0, 0, 0],
      ['exceeds', 1, 0, 1, 1],
      ['meets', 1, 0, 1, 2],
      ['partially_meets', 1, 0, 1, 0],
      ['needs_improvement', 0, 0, 0, 0],
    ]);
    expect(table.grid).toHaveLength(9);
    expect(table.grid.map((c) => `${c.band}/${c.potential}:${c.people.length}`)).toEqual([
      'high/high:1', 'high/medium:0', 'high/low:0',
      'medium/high:0', 'medium/medium:1', 'medium/low:0',
      'low/high:0', 'low/medium:1', 'low/low:0',
    ]);
    expect(table.unplaced).toBe(4); // no grade and potential yet: Report B1, Manager B, Department Head A, and the admin's own, which is held back
    expect(table.withoutFinal).toBe(6); // the admin's own review is not theirs to grade, so not counted
    const own = table.rows.find((r) => r.id === adminReview);
    expect(own).toMatchObject({ own: true, proposedGrade: null, finalGrade: null });
  });

  it('sets a final grade and potential with a sealed note, for admins only, on someone else\'s review', async () => {
    await go('API-285', org.admin, { params: { id: a1 }, body: { finalGrade: 'exceeds', finalPotential: 'high', note: 'Agreed with the manager.' } });
    await go('API-285', org.admin, { params: { id: a2 }, body: { finalGrade: 'meets', finalPotential: 'medium', note: '' } });
    await refused(go('API-285', org.admin, { params: { id: a1 }, body: { finalGrade: 'legendary', finalPotential: 'high', note: '' } }), 'VALIDATION_FAILED');
    await refused(go('API-285', org.admin, { params: { id: adminReview }, body: { finalGrade: 'meets', finalPotential: 'high', note: '' } }), 'FORBIDDEN');
    const stored = await rows<{ calibration_note_ct: string | null }>('SELECT calibration_note_ct FROM ws_review WHERE id = ?1', a1);
    expect(stored[0]?.calibration_note_ct?.startsWith('v1.')).toBe(true);
    expect(stored[0]?.calibration_note_ct).not.toContain('Agreed');
    const seen = await detail(a1, org.admin);
    expect([seen.finalGrade, seen.finalPotential, seen.calibrationNote]).toEqual(['exceeds', 'high', 'Agreed with the manager.']);
    expect((await detail(a1, org.managerA)).calibrationNote).toBeNull(); // the note is the admins'
    const table = await go<WsReviewCalibration>('API-290', org.admin, { params: { id: cycleId } });
    expect(table.rows.find((r) => r.id === a1)).toMatchObject({ finalGrade: 'exceeds', hasNote: true });
    expect(table.rows.find((r) => r.id === a2)).toMatchObject({ finalGrade: 'meets', hasNote: false });
    expect(table.distribution.find((d) => d.key === 'meets')).toMatchObject({ proposed: 1, final: 1, current: 2 });
    expect(table.withoutFinal).toBe(4);
  });

  it('is invisible to the person until published', async () => {
    const person = await detail(a1, org.reportA1);
    expect([person.finalGrade, person.finalPotential, person.calibrationNote, person.publishedAt]).toEqual([null, null, null, null]);
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items[0]).toMatchObject({ finalGrade: null, next: 'wait' });
  });
});

describe('publishing', () => {
  it('shows each graded person their final grade and the manager\'s comments, and nothing more', async () => {
    const out = await advance(cycleId, org.admin, 'calibration');
    expect(out).toMatchObject({ state: 'published', published: 2 });
    const person = await detail(a1, org.reportA1);
    expect(person.finalGrade).toBe('exceeds');
    expect(person.assessment).toEqual({ comments: 'Steady, careful work.', submittedAt: NOW });
    expect(person.can.acknowledge).toBe(true);
    expect([person.proposedGrade, person.proposedPotential, person.finalPotential, person.promotion, person.calibrationNote]).toEqual([null, null, null, null, null]);
    expect(JSON.stringify(person)).not.toContain('next level');
    expect(JSON.stringify(person)).not.toContain('Agreed with');
    const mine = (await go<WsReviewMine>('API-280', org.reportA1)).items[0];
    expect(mine).toMatchObject({ next: 'acknowledge', finalGrade: { key: 'exceeds', label: 'Exceeds expectations', tier: 'upper' } }); // the second of five grades
    // someone without a final grade is not published, and sees nothing of their review
    expect((await go<WsReviewMine>('API-280', org.reportB1)).items[0]).toMatchObject({ publishedAt: null, finalGrade: null, next: 'wait' });
    expect(await rows('SELECT id FROM ws_review WHERE cycle_id = ?1 AND published_at IS NOT NULL', cycleId)).toHaveLength(2);
    await refused(go('API-285', org.admin, { params: { id: a1 }, body: { finalGrade: 'meets', finalPotential: 'low', note: '' } }), 'CONFLICT_STATE');
  });

  it('is acknowledged by the person, once, with an optional sealed comment', async () => {
    await refused(go('API-286', org.reportB1, { params: { id: b1 }, body: { comment: '' } }), 'CONFLICT_STATE');
    await go('API-286', org.reportA1, { params: { id: a1 }, body: { comment: 'Thank you, understood.' } });
    const stored = await rows<{ acknowledged_at: string; ack_note_ct: string }>('SELECT acknowledged_at, ack_note_ct FROM ws_review WHERE id = ?1', a1);
    expect(stored[0]?.acknowledged_at).toBe(NOW);
    expect(stored[0]?.ack_note_ct.startsWith('v1.')).toBe(true);
    expect(stored[0]?.ack_note_ct).not.toContain('Thank');
    await refused(go('API-286', org.reportA1, { params: { id: a1 }, body: { comment: '' } }), 'CONFLICT_STATE');
    expect((await detail(a1, org.reportA1)).acknowledgementNote).toBe('Thank you, understood.');
    expect((await detail(a1, org.managerA)).acknowledgementNote).toBe('Thank you, understood.');
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items[0]?.next).toBe('done');
    const summary = (await go<WsReviewCycles>('API-287', org.admin)).items.find((c) => c.id === cycleId);
    expect(summary?.counts).toEqual({ total: 7, selfSubmitted: 1, managerSubmitted: 3, graded: 2, published: 2, acknowledged: 1 });
  });

  it('closes, and a closed cycle takes nothing more', async () => {
    expect((await advance(cycleId, org.admin, 'published')).state).toBe('closed');
    await refused(advance(cycleId, org.admin, 'closed'), 'CONFLICT_STATE');
    await refused(go('API-286', org.reportA2, { params: { id: a2 }, body: { comment: '' } }), 'CONFLICT_STATE');
  });
});

describe('the next cycle', () => {
  let second: string;
  let secondA1: string;

  it('lists a person\'s published grades of earlier cycles on their review', async () => {
    second = (await go<{ id: string }>('API-288', org.admin, { body: { ...CYCLE, name: 'Next half year', periodFrom: '2027-01-01', periodTo: '2027-06-30', selfDueOn: '2027-06-20', managerDueOn: '2027-07-10' } })).id;
    await advance(second, org.admin, 'draft');
    secondA1 = await reviewOf(second, org.reportA1);
    const seen = await detail(secondA1, org.reportA1);
    expect(seen.history.map((h) => [h.cycle.name, h.finalGrade.label])).toEqual([['Half year review', 'Exceeds expectations']]);
    expect((await detail(secondA1, org.managerA)).history).toHaveLength(1);
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items.map((i) => i.cycle.name)).toEqual(['Next half year', 'Half year review']);
    // Report A2 was not published (the grade was set) ... and Report B1 has none to show
    expect((await detail(await reviewOf(second, org.reportB1), org.reportB1)).history).toEqual([]);
  });

  it('gives chosen people a later due date, and says who has one', async () => {
    const reviewIds = [secondA1];
    await refused(go('API-291', org.admin, { params: { id: second }, body: { kind: 'self', reviewIds, dueOn: '2027-06-20' } }), 'VALIDATION_FAILED'); // not later than the cycle's
    await refused(go('API-291', org.admin, { params: { id: second }, body: { kind: 'self', reviewIds: [b1], dueOn: '2027-06-30' } }), 'VALIDATION_FAILED'); // not in this cycle
    expect(await go('API-291', org.admin, { params: { id: second }, body: { kind: 'self', reviewIds, dueOn: '2027-06-30' } })).toEqual({ updated: 1 });
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items[0]?.selfDueOn).toBe('2027-06-30');
    expect((await detail(secondA1, org.reportA1)).selfDueOn).toBe('2027-06-30');
    expect((await detail(secondA1, org.reportA1)).managerDueOn).toBe('2027-07-10');
    const people = (await go<WsReviewCycleDetail>('API-294', org.admin, { params: { id: second } })).people;
    expect(people.find((p) => p.id === secondA1)).toMatchObject({ selfDueOn: '2027-06-30', selfExtended: true, managerExtended: false });
    expect(people.find((p) => p.subject.id === org.reportA2.id)).toMatchObject({ selfDueOn: '2027-06-20', selfExtended: false });
    expect((await go<WsReviewTeam>('API-281', org.managerA, { query: { cycleId: second } })).items.find((i) => i.id === secondA1)?.selfDueOn).toBe('2027-06-30');
    // a stage that is over takes no extension
    await advance(second, org.admin, 'self_review');
    await refused(go('API-291', org.admin, { params: { id: second }, body: { kind: 'self', reviewIds, dueOn: '2027-07-30' } }), 'CONFLICT_STATE');
    expect(await go('API-291', org.admin, { params: { id: second }, body: { kind: 'manager', reviewIds, dueOn: '2027-07-30' } })).toEqual({ updated: 1 });
    // a later batch never takes time away from someone already given more: later than the cycle's, earlier than theirs
    const a2Second = await reviewOf(second, org.reportA2);
    await refused(go('API-291', org.admin, { params: { id: second }, body: { kind: 'manager', reviewIds: [secondA1, a2Second], dueOn: '2027-07-20' } }), 'VALIDATION_FAILED');
    expect((await detail(secondA1, org.reportA1)).managerDueOn).toBe('2027-07-30');
    expect(await go('API-291', org.admin, { params: { id: second }, body: { kind: 'manager', reviewIds: [a2Second], dueOn: '2027-07-20' } })).toEqual({ updated: 1 });
  });

  it('takes the grade scale as the admin changed it, and keeps the old cycle\'s as it was', async () => {
    const scale = (await go<WsReviewSettings>('API-292', org.admin)).gradeScale;
    await refused(go('API-293', org.admin, { body: { gradeScale: scale.map((g, i) => (i === 0 ? { ...g, expectedShare: 30 } : g)) } }), 'VALIDATION_FAILED'); // shares no longer add up
    await refused(go('API-293', org.admin, { body: { gradeScale: scale.map((g, i) => (i === 0 ? { ...g, expectedShare: null } : g)) } }), 'VALIDATION_FAILED'); // some, not all
    await refused(go('API-293', org.admin, { body: { gradeScale: [scale[0], scale[0]] } }), 'VALIDATION_FAILED'); // one key twice
    const fewer = [
      { key: 'strong', label: 'Strong', description: 'Above the bar.', band: 'high', expectedShare: null },
      { key: 'solid', label: 'Solid', description: 'At the bar.', band: 'medium', expectedShare: null },
      { key: 'developing', label: 'Developing', description: 'Below the bar.', band: 'low', expectedShare: null },
    ];
    await go('API-293', org.admin, { body: { gradeScale: fewer } });
    expect((await go<WsReviewSettings>('API-292', org.admin)).gradeScale.map((g) => g.key)).toEqual(['strong', 'solid', 'developing']);
    const third = await go<{ id: string }>('API-288', org.admin, { body: { ...CYCLE, name: 'Third' } });
    expect((await go<WsReviewCycleDetail>('API-294', org.admin, { params: { id: third.id } })).cycle.gradeScale.map((g) => g.key)).toEqual(['strong', 'solid', 'developing']);
    expect((await go<WsReviewCycleDetail>('API-294', org.admin, { params: { id: cycleId } })).cycle.gradeScale).toHaveLength(5);
    expect((await detail(a1, org.reportA1)).finalGrade).toBe('exceeds');
    expect((await go<WsReviewMine>('API-280', org.reportA1)).items.find((i) => i.id === a1)?.finalGrade?.label).toBe('Exceeds expectations');
  });
});

describe('the context beside a review', () => {
  it('shows the person\'s goals and targets for the period, read from their own tables', async () => {
    const person = org.reportA2.id;
    const at = '2026-10-01T00:00:00.000Z';
    await rows(
      `INSERT INTO ws_objective (id, level, owner_person_id, title, period_key, period_from, period_to, state, status, weight, created_by_person_id, created_at, updated_at)
       VALUES ('0a000000-0000-4000-8000-000000000001', 'individual', ?1, 'Raise onboarding completion', '2026-Q4', '2026-10-01', '2026-12-31', 'active', 'at_risk', 60, ?1, ?2, ?2)`,
      person,
      at,
    );
    await rows(
      `INSERT INTO ws_key_result (id, objective_id, title, metric, start_value, target_value, current_value, weight, owner_person_id, ordinal, state, created_at, updated_at)
       VALUES ('0b000000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-000000000001', 'Completion rate', 'percent', 0, 100000, 40000, 1000, ?1, 0, 'active', ?2, ?2),
              ('0b000000-0000-4000-8000-000000000002', '0a000000-0000-4000-8000-000000000001', 'Guides written', 'number', 0, 10000, 10000, 1000, ?1, 1, 'active', ?2, ?2)`,
      person,
      at,
    );
    await rows(
      `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to, target_value, set_by_person_id, state, created_at, updated_at)
       VALUES ('0c000000-0000-4000-8000-000000000001', ?1, 'Leads a month', 'number', 'higher', 'sum', 'weekly', '2026-H2', '2026-07-01', '2026-12-31', 100000, ?2, 'active', ?3, ?3)`,
      person,
      org.managerA.id,
      at,
    );
    await rows(
      `INSERT INTO ws_target_entry (id, target_id, entry_on, value, note, entered_by_person_id, created_at, updated_at)
       VALUES ('0d000000-0000-4000-8000-000000000001', '0c000000-0000-4000-8000-000000000001', '2026-08-01', 30000, '', ?1, ?2, ?2),
              ('0d000000-0000-4000-8000-000000000002', '0c000000-0000-4000-8000-000000000001', '2026-09-01', 20000, '', ?1, ?2, ?2)`,
      person,
      at,
    );
    const seen = await detail(a2, org.managerA);
    expect(seen.context.goals).toEqual({
      objectives: [{ id: '0a000000-0000-4000-8000-000000000001', title: 'Raise onboarding completion', status: 'at_risk', progress: 70, weight: 60, keyResultCount: 2 }],
      averageProgress: 70,
    });
    expect(seen.context.targets).toEqual([
      { id: '0c000000-0000-4000-8000-000000000001', metricName: 'Leads a month', periodLabel: '2026-H2', unit: 'number', targetValue: 100000, actualValue: 50000, achievementPercent: 50 },
    ]);
    expect(seen.context.feedback).toBeNull();
    expect((await detail(a2, org.reportA2)).context.goals.averageProgress).toBe(70); // the person sees their own
  });

  it('summarises released 360 feedback as averages, leaving out a group too small to be anonymous and what the person said of themselves', async () => {
    const subject = org.reportA2.id;
    const questions = JSON.stringify([
      { id: 'delivers', kind: 'rating', text: 'Delivers what they commit to.', required: true },
      { id: 'keep', kind: 'text', text: 'What to keep doing?', required: false },
    ]);
    const request = '0e000000-0000-4000-8000-000000000001';
    const alone = '0e000000-0000-4000-8000-000000000002';
    const at = '2026-11-01T00:00:00.000Z';
    for (const [id, anonymity] of [[request, 'anonymous'], [alone, 'anonymous']] as const) {
      await rows(
        `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, anonymity, state, released_at, released_by_person_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'request', 'Feedback', ?4, ?5, 'released', ?6, ?3, ?6, ?6)`,
        id,
        subject,
        org.managerA.id,
        questions,
        anonymity,
        at,
      );
    }
    const keyed = await org.ctx(org.managerA);
    const answer = async (reviewerRowId: string, requestId: string, reviewer: TestPerson, rating: number, relationship = 'peer') => {
      const ct = await sealJson(keyed, [{ questionId: 'delivers', rating, text: null }], { table: 'ws_feedback_reviewer', column: 'answers_ct', rowId: reviewerRowId });
      await rows(
        `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?6, 'submitted', ?4, ?5, ?5, ?5)`,
        reviewerRowId,
        requestId,
        reviewer.id,
        ct,
        at,
        relationship,
      );
    };
    await answer('0f000000-0000-4000-8000-000000000001', request, org.reportA1, 4);
    await answer('0f000000-0000-4000-8000-000000000002', request, org.managerB, 5);
    await answer('0f000000-0000-4000-8000-000000000004', request, org.head, 3);
    await answer('0f000000-0000-4000-8000-000000000003', alone, org.reportB1, 1);
    await answer('0f000000-0000-4000-8000-000000000005', request, org.reportA2, 1, 'self'); // what the person said of themselves
    const seen = await detail(a2, org.managerA);
    expect(seen.context.feedback).toEqual({ requests: 1, responses: 3, averageRating: 4000, byQuestion: [{ text: 'Delivers what they commit to.', average: 4000 }] });
    expect(JSON.stringify(seen)).not.toContain(org.reportA1.id.slice(0, 8)); // no reviewer is named
    expect(TODAY).toBe('2026-12-09');
  });
});

describe('what it costs', () => {
  const spent = async (id: string, who: TestPerson, input: { params?: Record<string, string> }): Promise<number> => {
    const ctx = await org.ctx(who);
    const before = ctx.budget.left().queries;
    await call(reviewsEndpoints, id, ctx, input);
    return before - ctx.budget.left().queries;
  };

  it('reads one review, a team, a calibration table and a cycle in a handful of queries each, never one a person', async () => {
    expect(await spent('API-282', org.admin, { params: { id: a2 } })).toBeLessThanOrEqual(8);
    expect(await spent('API-282', org.head, { params: { id: a2 } })).toBeLessThanOrEqual(9);
    expect(await spent('API-281', org.head, {})).toBeLessThanOrEqual(5);
    expect(await spent('API-290', org.admin, { params: { id: cycleId } })).toBeLessThanOrEqual(4);
    expect(await spent('API-294', org.admin, { params: { id: cycleId } })).toBeLessThanOrEqual(4);
  });

  it('answers a malformed id as it answers an unknown one', async () => {
    await code(call(reviewsEndpoints, 'API-282', await org.ctx(org.reportB1), { params: { id: 'not-an-id' } }));
  });
});

// Found in review: an admin who views as someone (API-347) is still the person on their own review. Viewing as their own
// manager, or as another admin, must not show them what is held back from them directly; and a draft stays its author's.
describe('an admin viewing as someone', () => {
  let adminB: TestPerson;
  let cycle: string;
  let adminBReview: string;
  let b1Review: string;
  const viewing = async (as: TestPerson, admin: TestPerson) => ({
    ...(await org.ctx(as)),
    viewAs: { adminPersonId: admin.id, adminPersonRef: admin.ref, adminDisplayName: 'HR Admin B', startedAt: NOW, expiresAt: NOW },
  });
  const assess = { comments: 'Runs the payroll close well.', proposedGrade: 'strong', proposedPotential: 'high', promotionRecommended: true, promotionNote: 'Ready to lead the function.' };

  beforeAll(async () => {
    // a second admin, who reports to Manager B: Manager B writes their assessment, HR Admin A calibrates it
    adminB = await addPerson('HR Admin B', { managerId: org.managerB.id, admin: true });
    cycle = (await go<{ id: string }>('API-288', org.admin, { body: { ...CYCLE, name: 'View-as check' } })).id;
    await advance(cycle, org.admin, 'draft');
    await advance(cycle, org.admin, 'self_review');
    adminBReview = await reviewOf(cycle, adminB);
    b1Review = await reviewOf(cycle, org.reportB1);
  });

  it('does not show a manager\'s unsent draft to an admin viewing as that manager, as it is not shown to the admin directly', async () => {
    await go('API-284', org.managerB, { params: { id: b1Review }, body: { ...assess, submit: false } });
    expect((await detail(b1Review, org.managerB)).assessment?.comments).toBe(assess.comments);
    expect((await detail(b1Review, org.admin)).assessment).toBeNull();
    const seen = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', await viewing(org.managerB, org.admin), { params: { id: b1Review } });
    expect(seen.viewer.recordedManager).toBe(true);
    expect([seen.assessment, seen.proposedGrade, seen.proposedPotential, seen.promotion]).toEqual([null, null, null, null]);
    expect(JSON.stringify(seen)).not.toContain('payroll');
  });

  it('hides the viewing admin\'s own review when they view as their manager: no grade, potential or promotion before it is published', async () => {
    await go('API-284', org.managerB, { params: { id: adminBReview }, body: { ...assess, submit: true } });
    // directly, Manager B reads it, and Admin B reads only their own part
    expect((await detail(adminBReview, org.managerB)).promotion).toEqual({ recommended: true, note: assess.promotionNote });
    expect((await detail(adminBReview, adminB)).proposedGrade).toBeNull();
    // through Manager B's eyes, Admin B is told their review is not there, and the team list leaves it out
    const asManager = await viewing(org.managerB, adminB);
    await refused(call(reviewsEndpoints, 'API-282', asManager, { params: { id: adminBReview } }), 'NOT_FOUND');
    const team = await call<WsReviewTeam>(reviewsEndpoints, 'API-281', await viewing(org.managerB, adminB), { query: { cycleId: cycle } });
    expect(team.items.map((i) => i.subject.displayName)).toEqual(['Report B1']);
    expect(JSON.stringify(team)).not.toContain(adminBReview);
    // and through the head's, who is above Manager B
    await refused(call(reviewsEndpoints, 'API-282', await viewing(org.head, adminB), { params: { id: adminBReview } }), 'NOT_FOUND');
    // Manager B's own list, with no one viewing, still has Admin B
    expect((await go<WsReviewTeam>('API-281', org.managerB, { query: { cycleId: cycle } })).items.map((i) => i.subject.displayName)).toEqual(['HR Admin B', 'Report B1']);
  });

  it('holds the viewing admin\'s own row back in calibration when they view as another admin', async () => {
    await advance(cycle, org.admin, 'manager_review');
    await go('API-285', org.admin, { params: { id: adminBReview }, body: { finalGrade: 'strong', finalPotential: 'high', note: 'Agreed by the panel.' } });
    const direct = await go<WsReviewCalibration>('API-290', org.admin, { params: { id: cycle } });
    expect(direct.rows.find((r) => r.id === adminBReview)).toMatchObject({ own: false, finalGrade: 'strong', promotionRecommended: true });

    const asAdmin = await viewing(org.admin, adminB);
    const table = await call<WsReviewCalibration>(reviewsEndpoints, 'API-290', asAdmin, { params: { id: cycle } });
    expect(table.rows.find((r) => r.id === adminBReview)).toMatchObject({
      own: true,
      proposedGrade: null,
      finalGrade: null,
      proposedPotential: null,
      finalPotential: null,
      promotionRecommended: false,
      hasNote: false,
    });
    // in no figure either: the distribution, the grid and the count without a final grade all leave it out
    expect(table.distribution.find((d) => d.key === 'strong')).toMatchObject({ proposed: 0, final: 0, current: 0 });
    expect(table.grid.flatMap((c) => c.people.map((p) => p.id))).not.toContain(adminBReview);
    expect(table.withoutFinal).toBe(direct.withoutFinal);
    await refused(call(reviewsEndpoints, 'API-282', await viewing(org.admin, adminB), { params: { id: adminBReview } }), 'NOT_FOUND');
    // Admin B directly: their own row is held back as well, and is not theirs to grade
    const own = await go<WsReviewCalibration>('API-290', adminB, { params: { id: cycle } });
    expect(own.rows.find((r) => r.id === adminBReview)).toMatchObject({ own: true, finalGrade: null });
    await refused(go('API-285', adminB, { params: { id: adminBReview }, body: { finalGrade: 'solid', finalPotential: 'low', note: '' } }), 'FORBIDDEN');
  });

  it('still shows a person their own released 360 summary when an admin views as them, and nobody\'s words', async () => {
    const seen = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', await viewing(org.reportA2, org.admin), { params: { id: a2 } });
    expect(seen.context.feedback).toMatchObject({ responses: 3, averageRating: 4000 });
    expect(JSON.stringify(seen.context.feedback)).not.toContain(org.reportA1.id);
  });
});

describe('a target of zero', () => {
  it('reads as met rather than failing the review page', async () => {
    const at = '2026-10-01T00:00:00.000Z';
    await rows(
      `INSERT INTO ws_target (id, subject_person_id, metric_name, unit, direction, aggregation, cadence, period_label, period_from, period_to, target_value, set_by_person_id, state, created_at, updated_at)
       VALUES ('0c000000-0000-4000-8000-000000000009', ?1, 'Incidents left open', 'number', 'higher', 'sum', 'weekly', '2026-H2', '2026-07-01', '2026-12-31', 0, ?2, 'active', ?3, ?3)`,
      org.reportA1.id,
      org.managerA.id,
      at,
    );
    await rows(
      `INSERT INTO ws_target_entry (id, target_id, entry_on, value, note, entered_by_person_id, created_at, updated_at)
       VALUES ('0d000000-0000-4000-8000-000000000009', '0c000000-0000-4000-8000-000000000009', '2026-08-01', 0, '', ?1, ?2, ?2)`,
      org.reportA1.id,
      at,
    );
    const seen = await detail(a1, org.managerA);
    expect(seen.context.targets.find((t) => t.metricName === 'Incidents left open')).toMatchObject({ targetValue: 0, actualValue: 0, achievementPercent: 100 });
  });
});
