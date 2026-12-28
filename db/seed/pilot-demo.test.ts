// The demo KPIs for imported people (pilot-demo.ts), on a synthetic input: KPIs, check-ins and default periods, and nothing that would read
// as something a colleague's manager said.
import { describe, expect, it } from 'vitest';
import { demoTeam, type DemoPerson, writePilotDemo } from './pilot-demo.ts';
import { pilotDemoStatements, STAGING_ONLY_GUARD } from './pilot-demo-sql.ts';
import { currentKek } from './seal.ts';
import type { InsertOp } from './writer.ts';

const person = (id: string, departmentName: string | null, managerId: string | null): DemoPerson => ({ id, departmentName, departmentId: departmentName === null ? null : `dept ${departmentName}`, managerId });

const PEOPLE: DemoPerson[] = [
  person('founder', null, null),
  person('t1', 'Tech & Engineering', 'founder'),
  ...Array.from({ length: 12 }, (_, i) => person(`t${i + 2}`, 'Tech & Engineering', 't1')),
  person('p1', 'Product', 'founder'),
  person('p2', 'Product', 'p1'),
  person('m1', 'Ads & Marketing', 'gone'),
  person('m2', 'Ads & Marketing', 'm1'),
  person('hr', 'People Operations', null),
];
const AS_OF = '2026-12-23';
/** 32 bytes 0…31, as the Worker tests' KEK (testkit.ts, which only the Worker tests can import). Never a deployed key. */
const TEST_KEK = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };

const inserts = (people = PEOPLE) => writePilotDemo(people, AS_OF, 'admin').writer.ops as InsertOp[];
const rows = (table: string, people = PEOPLE) => inserts(people).filter((o) => o.table === table).map((o) => o.row);

describe('which team a department is', () => {
  it.each([
    ['Tech & Engineering', 'tech'],
    ['Product', 'product'],
    ['Ads & Marketing', 'marketing'],
    ['People Operations', null],
    ['Leadership', null],
    [null, null],
  ])('%s', (name, team) => expect(demoTeam(name)).toBe(team));
});

describe('the demo KPIs', () => {
  it('writes only KPIs, check-ins and the departments\' default periods: no ratings, self feedback or notifications', () => {
    expect([...new Set(inserts().map((o) => o.table))].sort()).toEqual(['pilot_department_period', 'pilot_kpi', 'pilot_kpi_month']);
  });

  it('gives monthly defaults to Tech and Marketing and quarterly to Product', () => {
    expect(rows('pilot_department_period').map((r) => [r.org_unit_id, r.period, r.checkin]).sort()).toEqual([
      ['dept Ads & Marketing', 'monthly', 'monthly'],
      ['dept Product', 'quarterly', 'quarterly'],
      ['dept Tech & Engineering', 'monthly', 'monthly'],
    ]);
  });

  it('gives each member 2 to 3 KPIs from a manager who is here, mostly 1 own, and nothing to people outside the three teams', () => {
    const kpis = rows('pilot_kpi');
    expect(new Set(kpis.map((k) => k.person_id))).not.toContain('hr');
    expect(new Set(kpis.map((k) => k.person_id))).not.toContain('founder');
    for (const id of ['t2', 't3', 'p2', 'm2']) {
      const mine = kpis.filter((k) => k.person_id === id);
      expect(mine.filter((k) => k.origin === 'assigned').length, id).toBeGreaterThanOrEqual(2);
      expect(mine.filter((k) => k.origin === 'assigned').length, id).toBeLessThanOrEqual(3);
      for (const k of mine.filter((x) => x.origin === 'own')) expect(k.created_by).toBe(id);
    }
    expect(kpis.filter((k) => k.person_id === 't2' && k.origin === 'assigned').every((k) => k.created_by === 't1')).toBe(true);
    // m1's manager was not imported: own KPIs only
    expect(kpis.filter((k) => k.person_id === 'm1').every((k) => k.origin === 'own')).toBe(true);
    expect(kpis.filter((k) => k.person_id === 'm1').length).toBeGreaterThan(0);
    const owners = PEOPLE.filter((p) => demoTeam(p.departmentName) !== null);
    const one = owners.filter((p) => kpis.filter((k) => k.person_id === p.id && k.origin === 'own').length === 1);
    expect(one.length / owners.length).toBeGreaterThan(0.5);
    expect(kpis.filter((k) => k.person_id === 'p2').every((k) => k.period === 'quarterly' && k.checkin === 'quarterly')).toBe(true);
  });

  it('writes check-ins for October and November on every KPI, and December on most, none after yesterday', () => {
    const kpis = rows('pilot_kpi');
    const months = rows('pilot_kpi_month');
    for (const k of kpis) expect(months.filter((m) => m.kpi_id === k.id).map((m) => m.month)).toEqual(expect.arrayContaining(['2026-10', '2026-11']));
    const december = months.filter((m) => m.month === '2026-12').length;
    expect(december).toBeGreaterThan(kpis.length * 0.4);
    expect(december).toBeLessThan(kpis.length);
    for (const m of months) expect(String(m.self_at) < `${AS_OF}T00`).toBe(true);
  });

  it('dates nothing before a person joined: a recent joiner has no earlier check-ins, one who joins after yesterday has nothing', () => {
    const recent: DemoPerson = { ...person('t-new', 'Tech & Engineering', 't1'), joinedOn: '2026-11-15' };
    const future: DemoPerson = { ...person('t-later', 'Tech & Engineering', 't1'), joinedOn: AS_OF };
    const people = [...PEOPLE, recent, future];
    const kpis = rows('pilot_kpi', people);
    const mine = kpis.filter((k) => k.person_id === 't-new');
    expect(mine.length).toBeGreaterThan(0);
    for (const k of mine) expect(String(k.created_at) >= '2026-11-15').toBe(true);
    const months = rows('pilot_kpi_month', people).filter((m) => mine.some((k) => k.id === m.kpi_id));
    expect(months.map((m) => m.month)).not.toContain('2026-10');
    for (const m of months) expect(String(m.self_at) >= '2026-11-15').toBe(true);
    expect(kpis.filter((k) => k.person_id === 't-later')).toHaveLength(0);
  });

  it('is deterministic by person, whatever order the people were read in', () => {
    expect(inserts([...PEOPLE].reverse())).toEqual(inserts());
  });

  it('counts what it wrote', () => {
    const { counts } = writePilotDemo(PEOPLE, AS_OF, 'admin');
    expect(counts).toMatchObject({ people: 17, departments: 3, kpis: rows('pilot_kpi').length, checkins: rows('pilot_kpi_month').length });
    expect(counts.assigned + counts.own).toBe(counts.kpis);
  });

  it('becomes SQL guarded to staging, with no synthetic-only guard and no description in the clear', async () => {
    const kek = currentKek(TEST_KEK);
    if (!kek) throw new Error('no test KEK');
    const { statements } = await pilotDemoStatements(PEOPLE, AS_OF, kek);
    expect(statements[0]).toBe(STAGING_ONLY_GUARD);
    expect(statements.join('\n')).not.toContain('seed_synthetic_only');
    expect(statements.some((s) => s.startsWith('INSERT INTO data_key'))).toBe(true);
    expect(statements.join('\n')).not.toContain('Watch the error dashboard');
    expect(await pilotDemoStatements(PEOPLE, AS_OF, kek)).toEqual({ statements, counts: writePilotDemo(PEOPLE, AS_OF, 'admin').counts });
  });
});
