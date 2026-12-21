// The self feedback questions an admin sets (decision P10; API-386 to API-389) at handler level, on a migrations-only database: the
// company set, a department's own set, the refusals, versions, and the audit rows. Who answers them is self-feedback.worker.test.ts.
import { PILOT_SF_LEGACY_QUESTIONS, type PilotSfDepartmentSet, type PilotSfQuestionSets, PILOT_SF_QUESTIONS_MAX } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDepartment, call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../../workspace/core/testkit.ts';
import { questionsEndpoints as table } from './questions.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

type Input = { params?: Record<string, string>; body?: unknown };
const run = async <T>(who: TestPerson, id: string, input: Input = {}): Promise<T> => call<T>(table, id, await org.ctx(who), input);
const sets = () => run<PilotSfQuestionSets>(org.admin, 'API-386');
const deptSet = async (id: string) => (await sets()).departments.find((d) => d.department.id === id)!;
const add = (departmentId: string | null, text: string, who = org.admin) => run<{ id: string; version: number }>(who, 'API-387', { body: { departmentId, text } });
const update = (id: string, body: object, who = org.admin) => run<{ id: string; version: number }>(who, 'API-388', { params: { id }, body });
const mode = (departmentId: string, m: 'own' | 'company', who = org.admin) => run<PilotSfDepartmentSet>(who, 'API-389', { params: { id: departmentId }, body: { mode: m } });
const texts = (list: readonly { text: string }[]) => list.map((q) => q.text);
const conflict = (reason: string) => ({ code: 'CONFLICT_STATE', status: 409, details: { reason } });
const A = () => org.departments.a;

describe('reading the sets (API-386)', () => {
  it('shows the company set with its fixed ids, and every department on the company set until it switches', async () => {
    const all = await sets();
    expect(all.company.map((q) => ({ id: q.id, text: q.text, position: q.position, version: q.version }))).toEqual(
      PILOT_SF_LEGACY_QUESTIONS.map((q, i) => ({ id: q.id, text: q.text, position: i + 1, version: 1 })),
    );
    expect(all.departments.map((d) => d.department.name)).toEqual(['Department A', 'Department B']);
    for (const d of all.departments) expect(d).toMatchObject({ own: false, questions: [] });
  });

  it('is for admins: everyone else is FORBIDDEN, on every endpoint', async () => {
    const any = PILOT_SF_LEGACY_QUESTIONS[0].id;
    for (const who of [org.managerA, org.head, org.reportA1]) {
      await expect(run(who, 'API-386')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(add(null, 'A question?', who)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(update(any, { version: 1, text: 'Changed?' }, who)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(mode(A(), 'own', who)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect((await sets()).company).toHaveLength(3);
    expect(await rows(`SELECT seq FROM audit_event WHERE resource_type = 'pilot_sf_question'`)).toEqual([]);
  });
});

describe('the company set', () => {
  it('adds at the end, edits the text, moves one place and deletes, each with a new version and an audit row', async () => {
    const made = await add(null, 'What are you proud of?');
    expect(made.version).toBe(1);
    let company = (await sets()).company;
    expect(texts(company)).toEqual(['What went well?', 'What was hard?', 'What do you want to get better at?', 'What are you proud of?']);
    expect(company.map((q) => q.position)).toEqual([1, 2, 3, 4]);

    const edited = await update(made.id, { version: 1, text: 'What are you most proud of?' });
    expect(edited).toEqual({ id: made.id, version: 2 });
    const moved = await update(made.id, { version: 2, move: 'up' });
    expect(moved.version).toBe(3);
    company = (await sets()).company;
    expect(texts(company)).toEqual(['What went well?', 'What was hard?', 'What are you most proud of?', 'What do you want to get better at?']);
    // the neighbour moved down and its version moved on too
    expect(company.find((q) => q.id === PILOT_SF_LEGACY_QUESTIONS[2].id)?.version).toBe(2);
    await update(made.id, { version: 3, move: 'down' });
    expect(texts((await sets()).company).at(-1)).toBe('What are you most proud of?');

    const deleted = await update(made.id, { version: 4, archived: true });
    expect(deleted.version).toBe(5);
    expect(texts((await sets()).company)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
    expect(await rows(`SELECT archived FROM pilot_sf_question WHERE id = ?1`, made.id)).toEqual([{ archived: 1 }]); // archived, never removed
    // a deleted question is not there to change again
    await expect(update(made.id, { version: 5, text: 'Back?' })).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const events = await rows<{ actor: string; basis: string | null; ids: string }>(
      `SELECT actor_person_ref AS actor, basis, resource_ids_json AS ids FROM audit_event WHERE action = 'workspace.setting' AND resource_type = 'pilot_sf_question' ORDER BY seq`,
    );
    expect(events).toHaveLength(5); // add, edit, up, down, delete
    for (const e of events) expect(e).toMatchObject({ actor: org.admin.ref, basis: 'admin' });
    expect(JSON.parse(events[0]!.ids)).toEqual([made.id]);
  });

  it('moves nothing at the ends', async () => {
    const first = (await sets()).company[0]!;
    expect(await update(first.id, { version: first.version, move: 'up' })).toEqual({ id: first.id, version: first.version });
  });

  it('refuses a stale version and a body that asks for more than one change', async () => {
    const first = (await sets()).company[0]!;
    await expect(update(first.id, { version: first.version + 1, text: 'Changed?' })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    const ctx = withRivalBeforeWrite(await org.ctx(org.admin), async () => {
      await update(first.id, { version: first.version, text: 'What went well this month?' });
    });
    await expect(call(table, 'API-388', ctx, { params: { id: first.id }, body: { version: first.version, text: 'Mine?' } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    await expect(update(first.id, { version: first.version + 1, text: 'A?', move: 'down' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(update(first.id, { version: first.version + 1 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(update(first.id, { version: first.version + 1, text: 'x'.repeat(201) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(update(first.id, { version: first.version + 1, text: '  ' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const now = (await sets()).company[0]!;
    expect(now.text).toBe('What went well this month?');
    await update(now.id, { version: now.version, text: 'What went well?' }); // as it was
  });

  it('holds a set to ten active questions', async () => {
    while ((await sets()).company.length < PILOT_SF_QUESTIONS_MAX) await add(null, `Extra question ${(await sets()).company.length + 1}?`);
    await expect(add(null, 'One too many?')).rejects.toMatchObject(conflict('too_many_questions'));
    expect((await sets()).company).toHaveLength(10);
    // a deleted one makes room
    const last = (await sets()).company.at(-1)!;
    await update(last.id, { version: last.version, archived: true });
    await expect(add(null, 'Room now?')).resolves.toMatchObject({ version: 1 });
    // and put the company set back
    for (const q of (await sets()).company.slice(3)) await update(q.id, { version: q.version, archived: true });
    expect((await sets()).company).toHaveLength(3);
  });

  it('refuses to delete the last active question of the set', async () => {
    const [a, b, c] = (await sets()).company;
    await update(a!.id, { version: a!.version, archived: true });
    await update(b!.id, { version: b!.version, archived: true });
    await expect(update(c!.id, { version: c!.version, archived: true })).rejects.toMatchObject(conflict('last_question'));
    expect((await sets()).company).toHaveLength(1);
    for (const q of [a!, b!]) await rows(`UPDATE pilot_sf_question SET archived = 0, version = version + 1 WHERE id = ?1`, q.id);
    expect(texts((await sets()).company)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
  });
});

describe('a department set', () => {
  it('copies the company set when it switches to its own, and refuses a second switch', async () => {
    const set = await mode(A(), 'own');
    expect(set).toMatchObject({ department: { id: A(), name: 'Department A' }, own: true });
    expect(texts(set.questions)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
    expect(set.questions.map((q) => q.position)).toEqual([1, 2, 3]);
    // copies, with ids of their own
    for (const q of set.questions) expect(PILOT_SF_LEGACY_QUESTIONS.map((l) => l.id)).not.toContain(q.id);
    await expect(mode(A(), 'own')).rejects.toMatchObject(conflict('has_own_questions'));
    expect((await deptSet(A())).questions).toHaveLength(3);
    expect((await deptSet(org.departments.b)).own).toBe(false);
  });

  it('edits its own set without touching the company set or another department', async () => {
    const added = await add(A(), 'What did you ship?');
    expect(texts((await deptSet(A())).questions).at(-1)).toBe('What did you ship?');
    const mineFirst = (await deptSet(A())).questions[0]!;
    await update(mineFirst.id, { version: mineFirst.version, text: 'What moved forward?' });
    await update(added.id, { version: 1, move: 'up' });
    expect(texts((await deptSet(A())).questions)).toEqual(['What moved forward?', 'What was hard?', 'What did you ship?', 'What do you want to get better at?']);
    expect(texts((await sets()).company)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
    expect((await deptSet(org.departments.b)).questions).toEqual([]);
    expect(texts((await run<{ company: { text: string }[] }>(org.admin, 'API-386')).company)).toHaveLength(3);
  });

  it('refuses to add to a department that uses the company set (it switches first)', async () => {
    await expect(add(org.departments.b, 'Our own?')).rejects.toMatchObject(conflict('uses_company_questions'));
    expect((await deptSet(org.departments.b)).questions).toEqual([]);
  });

  it('refuses a department that is not one, and holds its own set to ten', async () => {
    await expect(add('3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f', 'Nowhere?')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(mode('3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f', 'own')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    while ((await deptSet(A())).questions.length < 10) await add(A(), `More ${(await deptSet(A())).questions.length}?`);
    await expect(add(A(), 'Eleven?')).rejects.toMatchObject(conflict('too_many_questions'));
  });

  it('holds the last question of its own set too, and a switch to the company set archives all of its own', async () => {
    for (const q of (await deptSet(A())).questions.slice(1)) await update(q.id, { version: q.version, archived: true });
    const only = (await deptSet(A())).questions[0]!;
    await expect(update(only.id, { version: only.version, archived: true })).rejects.toMatchObject(conflict('last_question'));
    const back = await mode(A(), 'company');
    expect(back).toMatchObject({ own: false, questions: [] });
    expect(await rows(`SELECT count(*) AS n FROM pilot_sf_question WHERE department_id = ?1 AND archived = 0`, A())).toEqual([{ n: 0 }]);
    // switching back to company when already on it changes nothing; a new own set is a fresh copy of the company's
    await expect(mode(A(), 'company')).resolves.toMatchObject({ own: false });
    expect(texts((await mode(A(), 'own')).questions)).toEqual(PILOT_SF_LEGACY_QUESTIONS.map((q) => q.text));
    await mode(A(), 'company');
  });

  it('writes an audit row for each switch', async () => {
    const events = await rows<{ n: number }>(`SELECT count(*) AS n FROM audit_event WHERE action = 'workspace.setting' AND resource_type = 'pilot_sf_question' AND details_json LIKE '%mode%'`);
    expect(events[0]?.n).toBe(4); // own, company, own, company (the second company switch changed nothing)
  });
});

describe('audit ids and archived departments', () => {
  const eventIds = async (field: string) =>
    (await rows<{ ids: string }>(`SELECT resource_ids_json AS ids FROM audit_event WHERE action = 'workspace.setting' AND resource_type = 'pilot_sf_question' AND details_json LIKE ?1 ORDER BY seq`, `%${field}%`)).map(
      (r) => JSON.parse(r.ids) as string[],
    );

  it('names the questions a switch created and archived, not the department', async () => {
    const dept = await addDepartment('Department C');
    const before = (await eventIds('mode')).length;
    const set = await mode(dept, 'own');
    const created = set.questions.map((q) => q.id);
    expect((await eventIds('mode')).slice(before)).toEqual([created]);
    await mode(dept, 'company');
    expect((await eventIds('mode')).slice(before)).toEqual([created, created]);
    expect(created).not.toContain(dept);
  });

  it('refuses an archived department, and a pod, on API-387 and API-389', async () => {
    const dept = await addDepartment('Department D');
    await mode(dept, 'own');
    await rows(`UPDATE org_unit SET archived = 1, version = version + 1 WHERE id = ?1`, dept);
    const pod = crypto.randomUUID();
    await rows(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'pod', 'Pod X', ?2, 'app', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`, pod, A());
    for (const id of [dept, pod]) {
      await expect(add(id, 'Nowhere?')).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(mode(id, 'company')).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(mode(id, 'own')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect((await sets()).departments.map((d) => d.department.id)).not.toContain(dept);
  });
});
