// WI-LL-09's facts statements against the real schema and AG-02's seed (08 §6.3, §6.6): run as a module runs them,
// in one read batch, for seeded pairs and for lines, delegations, moves and assignments at their boundaries. The seed
// and every person made here are synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { type CapabilityFacts, capabilityFacts, capabilityQuery, type RelationshipFacts, relationshipFacts, relationshipQuery } from '@pms/policy';
import { prepare, readBatch } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { addDays, type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { seedTestDatabase } from '../../../db/seed/testkit.ts';
import { addLine, addPerson } from './test-fixtures';

const db = env.DB;
/** Noon IST on the seed's as-of date, so the seed's lines, units and cycles read as written. */
let NOW: IsoInstant;
let TODAY: IsoDate;
const T = '2026-01-01T00:00:00.000Z';

beforeAll(async () => {
  const seed = await seedTestDatabase(db);
  NOW = `${seed.asOf}T06:30:00.000Z` as IsoInstant;
  TODAY = istDate(NOW);
});

async function relationships(me: string, s: string): Promise<RelationshipFacts> {
  const q = relationshipQuery(me, s, NOW);
  const [res] = await readBatch(db, [prepare(db, q.sql, q.params)], new Budget(REQUEST_LIMITS));
  return relationshipFacts(res?.results[0]);
}

async function capabilities(p: string): Promise<CapabilityFacts> {
  const q = capabilityQuery(p, NOW);
  const [res] = await readBatch(db, [prepare(db, q.sql, q.params)], new Budget(REQUEST_LIMITS));
  return capabilityFacts(res?.results[0]);
}

async function seeded(employeeNumber: string): Promise<string> {
  const row = await db.prepare('SELECT id FROM person WHERE employee_number = ?1').bind(employeeNumber).first<{ id: string }>();
  if (row === null) throw new Error(`not seeded: ${employeeNumber}`);
  return row.id;
}

/** Two people with no roster place, so only what a test adds relates them. */
async function pair() {
  return { manager: (await addPerson(db, { basis: false })).id, report: (await addPerson(db, { basis: false })).id };
}

describe('relationshipQuery over the seed', () => {
  it("reads a Tech engineer's manager, skip-level and department head, their department and joining date", async () => {
    const engineer = await seeded('SYN-T107');
    const unit = await db
      .prepare("SELECT u.org_unit_id AS id, p.joined_on AS joined FROM person_org_unit u JOIN person p ON p.id = u.person_id WHERE u.person_id = ?1 AND u.kind = 'department'")
      .bind(engineer)
      .first<{ id: string; joined: string }>();
    const manager = await relationships(await seeded('SYN-T002'), engineer);
    // the manager is accountable for the engineer's check-in, so is also its assigned reviewer (08 §6.6)
    expect(manager).toEqual({ rels: new Set(['primary_manager', 'assigned_reviewer']), delegationCoversFrom: null, subjectDepartmentId: unit?.id, currentPeriodFrom: unit?.joined });
    expect((await relationships(await seeded('SYN-T001'), engineer)).rels).toEqual(new Set(['skip_level', 'department_head']));
    expect((await relationships(await seeded('SYN-H002'), engineer)).rels).toEqual(new Set());
    expect((await relationships(engineer, engineer)).rels).toEqual(new Set());
  });

  it("reads an old manager who still reviews someone's goals as their assigned reviewer only", async () => {
    const row = await db
      .prepare(
        `SELECT a.accountable_person_id AS me, a.subject_person_id AS s FROM assignment a JOIN cycle c ON c.id = a.cycle_id
          WHERE c.kind = 'goals' AND c.state IN ('open','closing','finalising') AND a.state <> 'cancelled'
            AND NOT EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.person_id = a.subject_person_id AND rl.manager_person_id = a.accountable_person_id
                  AND rl.kind = 'primary' AND rl.voided_at IS NULL AND rl.valid_from <= ?1 AND (rl.valid_to IS NULL OR rl.valid_to > ?1))
            AND NOT EXISTS (SELECT 1 FROM org_ancestor o WHERE o.ancestor_id = a.accountable_person_id AND o.descendant_id = a.subject_person_id)
          LIMIT 1`,
      )
      .bind(TODAY)
      .first<{ me: string; s: string }>();
    expect(row).not.toBeNull();
    expect((await relationships(row?.me ?? '', row?.s ?? '')).rels).toEqual(new Set(['assigned_reviewer']));
  });
});

describe('lines, delegations and moves at their boundaries', () => {
  it('counts a primary line on [valid_from, valid_to), and never a dotted one (AZ-33, AZ-77)', async () => {
    const cases: [Parameters<typeof addLine>[3], boolean][] = [
      [{ validTo: addDays(TODAY, 1) }, true],
      [{ validTo: TODAY }, false],
      [{ validFrom: TODAY }, true],
      [{ validFrom: addDays(TODAY, 1) }, false],
      [{ kind: 'dotted' }, false],
    ];
    for (const [line, counts] of cases) {
      const { manager, report } = await pair();
      await addLine(db, report, manager, line);
      expect((await relationships(manager, report)).rels.has('primary_manager')).toBe(counts);
      expect((await capabilities(manager)).hasReports).toBe(counts);
    }
  });

  it("makes an active delegation's delegate, with its covers_from, and an ended one nobody", async () => {
    const { manager, report } = await pair();
    const [active, ended] = [(await addPerson(db, { basis: false })).id, (await addPerson(db, { basis: false })).id];
    const delegation = (delegate: string, state: string, coversFrom: string) =>
      db
        .prepare(
          `INSERT INTO delegation (id, subject_person_id, delegator_person_id, delegate_person_id, created_by_role, valid_from, valid_to, covers_from,
             state, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'manager', ?5, ?6, ?7, ?8, ?9, ?9)`,
        )
        .bind(uuid(), report, manager, delegate, addDays(TODAY, -10), addDays(TODAY, 20), coversFrom, state, T)
        .run();
    await delegation(ended, 'ended', addDays(TODAY, -60));
    await delegation(active, 'active', addDays(TODAY, -30));
    expect(await relationships(active, report)).toMatchObject({ rels: new Set(['delegate']), delegationCoversFrom: addDays(TODAY, -30) });
    expect((await capabilities(active)).isDelegate).toBe(true);
    expect(await relationships(ended, report)).toMatchObject({ rels: new Set(), delegationCoversFrom: null });
    expect((await capabilities(ended)).isDelegate).toBe(false);
  });

  it('shows a receiving manager a move waiting for them, before the line exists (D50)', async () => {
    const { manager: from, report } = await pair();
    const to = (await addPerson(db, { basis: false })).id;
    await addLine(db, report, from);
    const move = (state: string) =>
      db
        .prepare(
          `INSERT INTO team_change (id, kind, subject_person_id, requested_by_person_id, requested_by_role, from_manager_person_id, to_manager_person_id,
             effective_on, state, expires_on, created_at, updated_at) VALUES (?1, 'move', ?2, ?3, 'manager', ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
        )
        .bind(uuid(), report, from, to, addDays(TODAY, 7), state, addDays(TODAY, 14), T)
        .run();
    await move('declined');
    expect(await capabilities(to)).toMatchObject({ moveWaiting: false, hasReports: false });
    await move('requested');
    expect(await capabilities(to)).toMatchObject({ moveWaiting: true, hasReports: false });
    expect((await relationships(to, report)).rels).toEqual(new Set());
  });
});

describe('the current employment period (AZ-34)', () => {
  // The seed's people have employee numbers; the people this file adds have none and no employment period.
  it('is open for every active or on-notice person in the seed, so only exited people lose their relationship bases', async () => {
    const without = await db
      .prepare(
        `SELECT p.employee_number AS n FROM person p WHERE p.status IN ('active', 'on_notice') AND p.employee_number IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM employment_period e WHERE e.person_id = p.id AND e.exited_on IS NULL)`,
      )
      .all<{ n: string }>();
    expect(without.results).toEqual([]);
    const counted = await db
      .prepare("SELECT count(*) AS n FROM person WHERE status IN ('active', 'on_notice') AND employee_number IS NOT NULL")
      .first<{ n: number }>();
    expect(counted?.n).toBeGreaterThan(0);
  });
});

describe('capabilityQuery over the seed', () => {
  it("reads a manager's reports and reviewees, a head's oversight and a member's goals", async () => {
    expect(await capabilities(await seeded('SYN-T002'))).toMatchObject({ hasReports: true, hasReviewees: true, inGoals: true, isDepartmentHead: false });
    expect(await capabilities(await seeded('SYN-T001'))).toMatchObject({ isSkipLevel: true, isDepartmentHead: true });
    expect(await capabilities(await seeded('SYN-T107'))).toEqual({
      hasReports: false,
      isSkipLevel: false,
      isDepartmentHead: false,
      isDelegate: false,
      hasReviewees: false,
      hasGoalReviewees: false,
      inGoals: true,
      moveWaiting: false,
      hasCheckinWork: true, // the subject of Tech's monthly check-in
    });
  });
});
