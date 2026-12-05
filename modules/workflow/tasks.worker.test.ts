// My tasks (API-007) on the seed, at 11:00 IST on 2 December 2026: November's check-ins are in their grace period
// until the 5th, December's opened on the 1st (db/seed/checkins.ts). The tests share one database and run in order.
import { MyTasks, type Task } from '@pms/contracts/api';
import { AppError, toAppError, toErrorBody } from '@pms/platform/errors';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { seedTestDatabase } from '../../db/seed/testkit.ts';
import { taskRoutes } from './routes.ts';
import { myTasks } from './tasks.ts';

const NOW = '2026-12-02T05:30:00.000Z' as IsoInstant;
type Hold = Extract<Task, { kind: 'hold_checkin' }>;

async function one<T>(sql: string, ...binds: unknown[]): Promise<T> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<T>();
  if (row === null) throw new Error(`no row: ${sql}`);
  return row;
}

const idOf = async (employeeNumber: string) => (await one<{ id: string }>('SELECT id FROM person WHERE employee_number = ?', employeeNumber)).id;

async function tasksOf(personId: string, now: IsoInstant = NOW): Promise<Task[]> {
  return MyTasks.parse(await myTasks({ db: env.DB, budget: new Budget(REQUEST_LIMITS), now, actor: { personId } })).tasks;
}

const holds = (tasks: readonly Task[], periodKey?: string) =>
  tasks.filter((t): t is Hold => t.kind === 'hold_checkin' && (periodKey === undefined || t.cycle.periodKey === periodKey));

/** The check-in assignments a person is accountable for in a month, in one state. */
async function assignments(accountable: string, periodKey: string, state: 'pending' | 'in_progress'): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT a.id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
      WHERE a.accountable_person_id = ? AND a.kind = 'checkin' AND c.period_key = ? AND a.state = ? ORDER BY a.id`,
  )
    .bind(accountable, periodKey, state)
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

let managerA: string; // Tech Manager A: no draft in the seed
let managerB: string; // Tech Manager B: a November draft in progress
let report: string; // Tech Manager A's report with a November check-in awaiting acknowledgement
let engineer: string; // Tech Engineer 07: manages no one, nothing to acknowledge

beforeAll(async () => {
  await seedTestDatabase(env.DB);
  managerA = await idOf('SYN-T002');
  managerB = await idOf('SYN-T003');
  report = await idOf('SYN-T101');
  engineer = await idOf('SYN-T107');
});

describe('My tasks (API-007)', () => {
  it("gives a Tech manager their reports' December check-ins to start, and their November draft by its record", async () => {
    const tasks = await tasksOf(managerB);
    const december = holds(tasks, '2026-12');
    expect(december.map((t) => t.assignmentId).sort()).toEqual(await assignments(managerB, '2026-12', 'pending'));
    for (const t of december) {
      expect(t).toMatchObject({ state: 'pending', recordId: null, onBehalfOf: null, dueOn: '2026-12-31', closesOn: '2027-01-05' });
      expect(t.subject.displayName).toMatch(/./);
    }
    const draft = await one<{ id: string; assignment_id: string }>(
      `SELECT r.id, r.assignment_id FROM record r JOIN person p ON p.id = r.author_person_id WHERE r.state = 'draft' AND p.employee_number = 'SYN-T003'`,
    );
    expect(holds(tasks).filter((t) => t.state === 'in_progress')).toEqual([
      expect.objectContaining({ assignmentId: draft.assignment_id, recordId: draft.id, cycle: expect.objectContaining({ periodKey: '2026-11' }), dueOn: '2026-11-30' }),
    ]);
  });

  it('puts overdue work first: their own acknowledgement, then November in grace, then December', async () => {
    const tasks = await tasksOf(managerB);
    const due = tasks.map((t) => t.dueOn);
    expect(due).toEqual([...due].sort());
    expect(tasks[0]).toMatchObject({ kind: 'acknowledge_checkin', dueOn: '2026-10-14' }); // their own October check-in (D88)
    expect(holds(tasks, '2026-11')).toHaveLength((await assignments(managerB, '2026-11', 'pending')).length + 1);
  });

  it('asks a report to acknowledge their shared check-in, and nothing else', async () => {
    const shared = await one<{ id: string }>(`SELECT id FROM record WHERE subject_person_id = ? AND ack_state = 'awaiting'`, report);
    expect(await tasksOf(report)).toEqual([
      { kind: 'acknowledge_checkin', recordId: shared.id, programme: expect.objectContaining({ title: expect.any(String) }), recordOn: '2026-11-12', dueOn: '2026-11-20' },
    ]);
    expect((await tasksOf(managerA)).some((t) => t.kind === 'acknowledge_checkin' && t.recordId === shared.id)).toBe(false); // not the manager's
  });

  it('gives someone outside those relationships neither', async () => {
    expect(await tasksOf(engineer)).toEqual([]);
    const hrAdmin = await tasksOf(await idOf('SYN-H002'));
    const theirs = new Set([...(await assignments(managerA, '2026-12', 'pending')), ...(await assignments(managerB, '2026-12', 'pending'))]);
    expect(hrAdmin.filter((t) => t.kind === 'hold_checkin' && theirs.has(t.assignmentId))).toEqual([]);
  });
});

describe("November's grace period (B-03, B-04; 09 §4.2)", () => {
  it('keeps November’s check-ins as overdue tasks until the grace period ends, then drops them', async () => {
    const november = await assignments(managerA, '2026-11', 'pending');
    expect(november.length).toBeGreaterThan(0);
    const now = holds(await tasksOf(managerA), '2026-11');
    expect(now.map((t) => t.assignmentId).sort()).toEqual(november);
    expect(now.every((t) => t.dueOn === '2026-11-30' && t.closesOn === '2026-12-05')).toBe(true);
    const lastMoment = await tasksOf(managerA, '2026-12-05T18:29:59.999Z' as IsoInstant); // 23:59:59.999 IST on the 5th
    expect(holds(lastMoment, '2026-11')).toHaveLength(november.length);
    const after = await tasksOf(managerA, '2026-12-05T18:30:00.000Z' as IsoInstant); // midnight IST: the window has closed
    expect(holds(after, '2026-11')).toEqual([]);
    expect(holds(after, '2026-12')).toHaveLength((await assignments(managerA, '2026-12', 'pending')).length);
    expect(after.filter((t) => t.kind === 'acknowledge_checkin')).toHaveLength(1); // acknowledging stays possible (D88)
    expect(holds(await tasksOf(managerB, '2026-12-05T18:30:00.000Z' as IsoInstant)).filter((t) => t.state === 'in_progress')).toEqual([]);
  });

  it('shows no December check-in before its window opens', async () => {
    const lastOfNovember = await tasksOf(managerA, '2026-11-30T18:29:59.999Z' as IsoInstant);
    expect(holds(lastOfNovember, '2026-12')).toEqual([]);
    expect(holds(lastOfNovember, '2026-11').length).toBeGreaterThan(0);
  });
});

describe('a delegate (AZ-63 to AZ-69; 09 §4.2 step 1)', () => {
  let assignment: string;
  const delegate = async (subject: string, from: string, to: string) =>
    env.DB.prepare(
      `INSERT INTO delegation (id, subject_person_id, delegator_person_id, delegate_person_id, created_by_role, valid_from, valid_to, covers_from, state, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, 'manager', '2026-12-01', '2026-12-31', '2026-04-01', 'active', ?, ?, 1)`,
    )
      .bind(crypto.randomUUID(), subject, from, to, NOW, NOW)
      .run();

  beforeAll(async () => {
    [assignment = ''] = await assignments(managerA, '2026-12', 'pending');
    const { subject_person_id } = await one<{ subject_person_id: string }>('SELECT subject_person_id FROM assignment WHERE id = ?', assignment);
    await delegate(subject_person_id, managerA, managerB);
  });

  it('moves the task to the delegate, "for" the manager', async () => {
    const theirs = holds(await tasksOf(managerB)).find((t) => t.assignmentId === assignment);
    expect(theirs).toMatchObject({ state: 'pending', onBehalfOf: { id: managerA } });
    expect(holds(await tasksOf(managerA)).some((t) => t.assignmentId === assignment)).toBe(false);
  });

  it("leaves a draft to its holder: the delegate's is not the manager's task", async () => {
    const a = await one<{ programme_id: string; programme_version_id: string; cycle_id: string; component_key: string; subject_person_id: string; delegation_id: string }>(
      `SELECT a.programme_id, c.programme_version_id, a.cycle_id, a.component_key, a.subject_person_id, d.id AS delegation_id
         FROM assignment a JOIN cycle c ON c.id = a.cycle_id JOIN delegation d ON d.subject_person_id = a.subject_person_id AND d.state = 'active'
        WHERE a.id = ?`,
      assignment,
    );
    const record = crypto.randomUUID(); // B-03 as the delegate would run it, without the content
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO record (id, kind, programme_id, programme_version_id, cycle_id, assignment_id, component_key, subject_person_id, author_person_id,
                             accountable_person_id, delegation_id, record_on, state, current_seq, created_at, updated_at, version)
         VALUES (?, 'checkin', ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-02', 'draft', 0, ?, ?, 1)`,
      ).bind(record, a.programme_id, a.programme_version_id, a.cycle_id, assignment, a.component_key, a.subject_person_id, managerB, managerA, a.delegation_id, NOW, NOW),
      env.DB.prepare(`UPDATE assignment SET state = 'in_progress', record_id = ?, updated_at = ?, version = version + 1 WHERE id = ?`).bind(record, NOW, assignment),
    ]);
    expect(holds(await tasksOf(managerB)).find((t) => t.assignmentId === assignment)).toMatchObject({ state: 'in_progress', recordId: record, onBehalfOf: { id: managerA } });
    expect(holds(await tasksOf(managerA)).some((t) => t.assignmentId === assignment)).toBe(false);
  });

  it("and the manager's own draft is not the delegate's task", async () => {
    const draft = await one<{ assignment_id: string; subject_person_id: string }>(
      `SELECT assignment_id, subject_person_id FROM record WHERE state = 'draft' AND author_person_id = ? AND delegation_id IS NULL`,
      managerB,
    );
    await delegate(draft.subject_person_id, managerB, managerA);
    expect(holds(await tasksOf(managerA)).some((t) => t.assignmentId === draft.assignment_id)).toBe(false);
    expect(holds(await tasksOf(managerB)).find((t) => t.assignmentId === draft.assignment_id)).toMatchObject({ state: 'in_progress', onBehalfOf: null });
  });

  it("drops the delegate's draft when the delegation ends, and gives the manager nothing until it is discarded (AZ-67)", async () => {
    await env.DB.prepare(
      `UPDATE delegation SET state = 'ended', ended_at = ?, updated_at = ?, version = version + 1
        WHERE delegator_person_id = ? AND delegate_person_id = ? AND state = 'active'`,
    )
      .bind(NOW, NOW, managerA, managerB)
      .run();
    expect(holds(await tasksOf(managerB)).some((t) => t.assignmentId === assignment)).toBe(false);
    expect(holds(await tasksOf(managerA)).some((t) => t.assignmentId === assignment)).toBe(false); // API-030 and JOB-18 discard it (not built)
  });
});

describe('over HTTP', () => {
  const app = taskRoutes({
    context: async (c) => {
      const who = c.req.header('X-Test-Person');
      if (who === undefined) throw new AppError('UNAUTHENTICATED', { reason: 'test_no_session' });
      return { db: env.DB, budget: new Budget(REQUEST_LIMITS), now: NOW, actor: { personId: await idOf(who) } };
    },
    steps: (route) => [
      async (c, next) => {
        c.header('X-Test-Route', `${route.id} ${route.method} ${route.path}`);
        await next();
      },
    ],
    onError: (err, c) => {
      const e = toAppError(err);
      return c.json(toErrorBody(e, 'test'), e.status as 400);
    },
  });

  it('answers GET /api/v1/me/tasks after the mount’s steps, and 401 without a session', async () => {
    const res = await app.request('/api/v1/me/tasks', { headers: { 'X-Test-Person': 'SYN-T101' } });
    expect([res.status, res.headers.get('X-Test-Route')]).toEqual([200, 'API-007 GET /api/v1/me/tasks']);
    expect(MyTasks.parse(await res.json()).tasks).toHaveLength(1);
    const anonymous = await app.request('/api/v1/me/tasks');
    expect([anonymous.status, (await anonymous.json<{ error: { code: string } }>()).error.code]).toEqual([401, 'UNAUTHENTICATED']);
  });
});
