// The pilot's Keka departments (API-412), the scoped preview (API-403) and the import (API-413), through the endpoints, with
// a fake Keka behind the global fetch. Synthetic people only. The clock is 9 December 2026, so three months back is 9 September.
import { env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PilotKekaImportResult, PilotKekaScope, PilotKekaSyncReport } from '@pms/contracts/api';
import { addDepartment, call, createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { pilotOrgEndpoints } from './endpoints.ts';
import { resetKekaTokenCache } from './keka-client.ts';
import { fakeKeka, type FakeKeka, KEKA_ENV, kekaEmployee } from './keka-fakes.ts';
import { importKekaPeople } from './keka-import.ts';

let org: TestOrg;
let keka: FakeKeka;

const DEPARTMENTS = [
  { id: 'kd-tech', name: 'Tech & Engineering', parentId: null, isArchived: false },
  { id: 'kd-product', name: 'Product', parentId: null, isArchived: false },
  { id: 'kd-mkt', name: 'Ads & Marketing', isArchived: false },
  { id: 'kd-sws', name: 'SWS', parentId: null, isArchived: false },
  // the same names under another unit, which the pilot leaves out
  { id: 'kd-sws-product', name: 'Product', parentId: 'kd-sws', isArchived: false },
  { id: 'kd-sales', name: 'Sales', parentId: '00000000-0000-0000-0000-000000000000', isArchived: false },
];
const PILOT = ['kd-tech', 'kd-product', 'kd-mkt'];

type Spec = Parameters<typeof kekaEmployee>[1] & { dept?: string };
/** An employee whose department is named by Keka id (the title only describes it). */
function emp(id: string, spec: Spec = {}): Record<string, unknown> {
  const { dept, ...o } = spec;
  const d = DEPARTMENTS.find((x) => x.id === dept);
  return { ...kekaEmployee(id, o), groups: [{ id: 'kg-loc', title: 'Pune', groupType: 3 }, ...(d === undefined ? [] : [{ id: d.id, title: d.name, groupType: 1 }])] };
}

const REPORTS = Array.from({ length: 30 }, (_, i) => `T-${String(i + 1).padStart(2, '0')}`);

/** Reports listed before their managers, so the order of creation is the import's own. */
function employees(): Record<string, unknown>[] {
  return [
    ...REPORTS.map((id) => emp(id, { dept: 'kd-tech', reportsTo: 'T-MGR' })),
    emp('T-INTERN', { dept: 'kd-tech', reportsTo: 'T-MGR', workerType: 2 }),
    emp('T-PART', { dept: 'kd-tech', reportsTo: 'T-MGR', timeType: 2 }),
    emp('T-NEW', { dept: 'kd-tech', reportsTo: 'T-MGR', joined: '2026-10-01', inProbation: false }),
    emp('T-SHORT', { dept: 'kd-tech', reportsTo: 'T-MGR', joined: '2026-09-10', inProbation: true }),
    emp('T-EXACT', { dept: 'kd-tech', reportsTo: 'T-MGR', joined: '2026-09-09', inProbation: true }),
    emp('T-MGR', { dept: 'kd-tech', reportsTo: 'FOUNDER' }),
    emp('P-1', { dept: 'kd-product', reportsTo: 'P-NEWMGR' }),
    emp('P-NEWMGR', { dept: 'kd-product', reportsTo: 'FOUNDER', joined: '2026-11-01' }),
    emp('M-1', { dept: 'kd-mkt', reportsTo: 'S-MGR' }),
    emp('S-MGR', { dept: 'kd-sales', reportsTo: 'S-BOSS' }),
    emp('S-BOSS', { dept: 'kd-sales' }),
    emp('SWS-1', { dept: 'kd-sws-product', reportsTo: 'T-MGR' }),
    emp('FOUNDER'),
    ...Array.from({ length: 420 }, (_, i) => emp(`X-${i}`, { dept: 'kd-sales', reportsTo: 'S-BOSS' })),
  ];
}
/** The members (T-MGR, the thirty, T-EXACT, P-1, M-1) and everyone above them (FOUNDER, P-NEWMGR, S-MGR and, above S-MGR, S-BOSS). */
const PILOT_COUNT = 38;

const admin = async () => ({ ...(await org.ctx(org.admin)), env: KEKA_ENV });
const scope = async (ids: string[] = PILOT) => call<PilotKekaScope>(pilotOrgEndpoints, 'API-412', await admin(), { body: { kekaDepartmentIds: ids } });
const preview = async () => call<PilotKekaSyncReport>(pilotOrgEndpoints, 'API-403', await admin());
const run = async () => call<PilotKekaImportResult>(pilotOrgEndpoints, 'API-413', await admin(), { body: {} });

interface Person {
  id: string;
  status: string;
  department: string | null;
  manager: string | null;
}
/** A person by Keka id, with their department's name and their manager's Keka id. */
const person = async (hr: string) =>
  (
    await rows<Person>(
      `SELECT p.id, p.status, u.name AS department,
              (SELECT m.hr_system_id FROM reporting_line rl JOIN person m ON m.id = rl.manager_person_id
                WHERE rl.person_id = p.id AND rl.kind = 'primary' AND rl.voided_at IS NULL AND rl.valid_to IS NULL) AS manager
         FROM person p LEFT JOIN org_unit u ON u.id = p.department_id WHERE p.hr_system_id = ?1`,
      hr,
    )
  )[0];
const count = async (table: string) => (await rows<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))[0]!.n;
const written = async () => Promise.all(['person', 'reporting_line', 'person_org_unit', 'pilot_keka_event', 'audit_event', 'ws_invitation'].map(count));
const departments = () => rows<{ name: string; hr_system_id: string | null }>(`SELECT name, hr_system_id FROM org_unit WHERE kind = 'department' AND archived = 0 ORDER BY name`);

beforeAll(async () => {
  org = await createTestOrg();
  await addDepartment('Product'); // unlinked, with a pilot department's name
  await env.DB.prepare(`UPDATE org_unit SET hr_system_id = 'kd-gone', version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
});
beforeEach(() => {
  resetKekaTokenCache();
  keka = fakeKeka();
  keka.departments = DEPARTMENTS;
  keka.list = employees();
  vi.stubGlobal('fetch', keka.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('before any department is chosen', () => {
  it('lists the top-level departments and brings in nobody', async () => {
    await env.DB.prepare(`UPDATE org_unit SET hr_system_id = NULL, version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
    const report = await preview();
    expect(report.scope).toEqual([]);
    expect(report.items).toEqual([]);
    expect(report.people).toMatchObject({ inKeka: 0, create: 0 });
    expect(report.managersFromOutside).toBe(0);
    expect(report.choices).toEqual([
      { kekaId: 'kd-mkt', name: 'Ads & Marketing', working: 1 },
      { kekaId: 'kd-product', name: 'Product', working: 2 },
      { kekaId: 'kd-sales', name: 'Sales', working: 422 },
      { kekaId: 'kd-sws', name: 'SWS', working: 0 },
      { kekaId: 'kd-tech', name: 'Tech & Engineering', working: 36 },
    ]);
    expect(await run()).toMatchObject({ created: 0, review: 0, failed: 0, items: [] });
    await env.DB.prepare(`UPDATE org_unit SET hr_system_id = 'kd-gone', version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
  });
});

describe('the pilot departments (API-412)', () => {
  it('refuses, writing nothing: a sub-department, an unknown one, a non-admin, no credentials, a Keka 403', async () => {
    const before = [await departments(), await written()];
    await expect(scope(['kd-sws-product'])).rejects.toMatchObject({ details: { refusal: 'keka_department_not_top_level' } });
    await expect(scope(['kd-tech', 'kd-nope'])).rejects.toMatchObject({ details: { refusal: 'keka_department_unknown' } });
    await expect(call(pilotOrgEndpoints, 'API-412', { ...(await org.ctx(org.managerA)), env: KEKA_ENV }, { body: { kekaDepartmentIds: PILOT } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(call(pilotOrgEndpoints, 'API-412', await org.ctx(org.admin), { body: { kekaDepartmentIds: PILOT } })).rejects.toMatchObject({ details: { refusal: 'keka_not_configured' } });
    keka.queue.push({ status: 403 });
    await expect(scope()).rejects.toMatchObject({ details: { refusal: 'keka_forbidden' } });
    expect([await departments(), await written()]).toEqual(before);
  });

  it('keeps, links by name or creates, unlinks the rest, and does nothing the second time', async () => {
    const first = await scope();
    // Keka allows 50 requests a minute: choosing departments reads the departments page and nothing of the employees
    expect(keka.calls.filter((c) => c.includes('/api/v1/'))).toEqual([expect.stringContaining('/hris/departments?')]);
    expect(first.departments.map((d) => [d.kekaId, d.name])).toEqual([
      ['kd-tech', 'Tech & Engineering'],
      ['kd-product', 'Product'],
      ['kd-mkt', 'Ads & Marketing'],
    ]);
    expect(await departments()).toEqual([
      { name: 'Ads & Marketing', hr_system_id: 'kd-mkt' },
      { name: 'Department A', hr_system_id: null },
      { name: 'Department B', hr_system_id: null },
      { name: 'Product', hr_system_id: 'kd-product' },
      { name: 'Tech & Engineering', hr_system_id: 'kd-tech' },
    ]);
    const audits = await count('audit_event');
    expect(await scope()).toEqual(first);
    expect(await count('audit_event')).toBe(audits);
  });
});

describe('the scoped preview (API-403)', () => {
  it('counts each department, why people are left out, and the managers from outside; writes nothing', async () => {
    const before = await written();
    const report = await preview();
    expect(report.scope.map(({ departmentId, ...d }) => (expect(departmentId).toBeTruthy(), d))).toEqual([
      { kekaId: 'kd-mkt', name: 'Ads & Marketing', working: 1, members: 1, excluded: { intern: 0, partTime: 0, under3Months: 0 }, probationFlagDisagrees: 0 },
      { kekaId: 'kd-product', name: 'Product', working: 2, members: 1, excluded: { intern: 0, partTime: 0, under3Months: 1 }, probationFlagDisagrees: 0 },
      // T-EXACT is "in probation" in Keka though three months in; T-NEW is not, though under three months
      { kekaId: 'kd-tech', name: 'Tech & Engineering', working: 36, members: 32, excluded: { intern: 1, partTime: 1, under3Months: 2 }, probationFlagDisagrees: 2 },
    ]);
    expect(report.managersFromOutside).toBe(4);
    expect(report.people).toEqual({ inKeka: PILOT_COUNT, create: PILOT_COUNT, link: 0, update: 0, unchanged: 0, review: 0, skip: 0 });
    const listed = report.items.map((i) => i.hrSystemId);
    for (const out of ['T-INTERN', 'T-PART', 'T-NEW', 'T-SHORT', 'SWS-1', 'X-1']) expect(listed, out).not.toContain(out);
    expect(report.items.find((i) => i.hrSystemId === 'T-01')).toMatchObject({ action: 'create', changes: ['department', 'manager'], flags: [], writes: true });
    expect(await written()).toEqual(before);
  });
});

describe('the import (API-413)', () => {
  it('is for admins and needs Keka', async () => {
    await expect(call(pilotOrgEndpoints, 'API-413', { ...(await org.ctx(org.managerA)), env: KEKA_ENV }, { body: {} })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(call(pilotOrgEndpoints, 'API-413', await org.ctx(org.admin), { body: {} })).rejects.toMatchObject({ details: { refusal: 'keka_not_configured' } });
    keka.queue.push({ status: 403 });
    await expect(run()).rejects.toMatchObject({ details: { refusal: 'keka_forbidden' } });
  });

  it('creates managers first, sends no email, and keeps to two queries a person', async () => {
    const mail = await count('notification');
    const ctx = await admin();
    const proto = Object.getPrototypeOf(env.DB.prepare('SELECT 1')) as Record<'run' | 'all' | 'first' | 'raw', (...a: unknown[]) => unknown>;
    const spies = [vi.spyOn(env.DB, 'batch'), ...(['run', 'all', 'first', 'raw'] as const).map((m) => vi.spyOn(proto, m))];
    let result: PilotKekaImportResult;
    try {
      result = await call<PilotKekaImportResult>(pilotOrgEndpoints, 'API-413', ctx, { body: {} });
    } finally {
      const trips = spies.reduce((n, s) => n + s.mock.calls.length, 0);
      for (const s of spies) s.mockRestore();
      expect(trips).toBeLessThanOrEqual(2 * PILOT_COUNT + 15);
    }
    expect(result).toEqual({ created: PILOT_COUNT, linked: 0, updated: 0, unchanged: 0, review: 0, failed: 0, items: [], truncated: false });
    // 456 records are three pages; with the token and the departments
    expect(keka.calls.length).toBeLessThanOrEqual(3 + 2);

    expect(await person('T-01')).toMatchObject({ status: 'active', department: 'Tech & Engineering', manager: 'T-MGR' });
    expect(await person('T-MGR')).toMatchObject({ department: 'Tech & Engineering', manager: 'FOUNDER' });
    expect(await person('FOUNDER')).toMatchObject({ department: null, manager: null });
    expect(await person('P-1')).toMatchObject({ manager: 'P-NEWMGR' });
    expect(await person('P-NEWMGR')).toMatchObject({ department: 'Product', manager: 'FOUNDER' });
    expect(await person('S-MGR')).toMatchObject({ department: null, manager: 'S-BOSS' });
    expect(await person('S-BOSS')).toMatchObject({ department: null, manager: null });
    for (const out of ['T-INTERN', 'T-NEW', 'T-SHORT', 'SWS-1', 'X-1']) expect(await person(out), out).toBeUndefined();
    // the founder is above the whole line
    expect(await rows(`SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`, (await person('FOUNDER'))!.id, (await person('T-01'))!.id)).toEqual([{ depth: 2 }]);
    // they can sign in, invited but not mailed
    const t1 = (await person('T-01'))!.id;
    expect(await rows(`SELECT 1 FROM identity_link WHERE person_id = ?1 AND state = 'unbound'`, t1)).toHaveLength(1);
    expect(await rows(`SELECT send_state, last_sent_at FROM ws_invitation WHERE person_id = ?1`, t1)).toEqual([{ send_state: 'not_configured', last_sent_at: null }]);
    expect(await count('notification')).toBe(mail);
    expect(await rows(`SELECT 1 FROM pilot_keka_event WHERE status = 'applied'`)).toHaveLength(PILOT_COUNT);
    expect(await rows(`SELECT DISTINCT actor_type FROM audit_event WHERE action = 'pilot.keka.ingest'`)).toEqual([{ actor_type: 'person' }]);
  });

  it('changes nothing the second time', async () => {
    const before = await written();
    expect(await run()).toEqual({ created: 0, linked: 0, updated: 0, unchanged: PILOT_COUNT, review: 0, failed: 0, items: [], truncated: false });
    expect(await written()).toEqual(before);
    expect((await preview()).people).toMatchObject({ create: 0, unchanged: PILOT_COUNT, review: 0 });
  });

  it('updates what Keka changed, links by work address, and keeps an admin\'s override', async () => {
    await call(pilotOrgEndpoints, 'API-397', await admin(), { params: { personId: (await person('T-01'))!.id }, body: { managerId: (await person('FOUNDER'))!.id } });
    keka.list = [
      ...employees().filter((e) => !['T-01', 'T-02'].includes(String(e.id))),
      emp('T-01', { dept: 'kd-tech', reportsTo: 'T-03' }),
      emp('T-02', { dept: 'kd-product', reportsTo: 'P-NEWMGR' }),
      emp('T-LINK', { dept: 'kd-tech', reportsTo: 'T-MGR', email: org.reportB1.email }),
    ];
    const result = await run();
    expect(result).toMatchObject({ created: 0, linked: 0, updated: 2, unchanged: PILOT_COUNT - 2, review: 1, failed: 0 });
    expect(result.items).toMatchObject([{ hrSystemId: 'T-01', action: 'review', flags: ['override_manager'], writes: false }]);
    // the flag stands on every check, and the preview says an import would write nothing for them
    expect((await preview()).items.filter((i) => i.writes)).toEqual([]);
    expect(await person('T-01')).toMatchObject({ manager: 'FOUNDER' });
    expect(await person('T-02')).toMatchObject({ department: 'Product', manager: 'P-NEWMGR' });
    expect((await person('T-LINK'))!.id).toBe(org.reportB1.id);
    const before = await written();
    await run();
    expect(await written()).toEqual(before);
  });

  it('never deactivates: who left Keka\'s list or the pilot is only reported', async () => {
    keka.list = [...employees().filter((e) => !['T-04', 'T-05'].includes(String(e.id))), emp('T-05', { dept: 'kd-tech', reportsTo: 'T-MGR', workerType: 2 })];
    const report = await preview();
    expect(report.items.find((i) => i.hrSystemId === 'T-04')).toMatchObject({ action: 'review', flags: ['not_working_in_keka'] });
    expect(report.items.find((i) => i.hrSystemId === 'T-05')).toMatchObject({ action: 'review', flags: ['left_pilot_scope'] });
    await run();
    expect([(await person('T-04'))!.status, (await person('T-05'))!.status]).toEqual(['active', 'active']);
  });

  it('flags a loop in Keka\'s lines, and creates a person with a personal address as anyone else', async () => {
    keka.list = [
      ...employees(),
      emp('C-A', { dept: 'kd-tech', reportsTo: 'C-B' }),
      emp('C-B', { dept: 'kd-tech', reportsTo: 'C-A' }),
      emp('D-BOSS', { dept: 'kd-tech', email: 'boss@elsewhere.test' }),
      emp('D-REPORT', { dept: 'kd-tech', reportsTo: 'D-BOSS' }),
    ];
    const predicted = await preview();
    const result = await run();
    expect(result).toMatchObject({ failed: 0 });
    const flags = Object.fromEntries(result.items.map((i) => [i.hrSystemId, i.flags]));
    expect(flags['D-BOSS']).toEqual(['no_company_address']);
    expect(flags['D-REPORT']).toBeUndefined();
    expect([flags['C-A'], flags['C-B']].filter(Boolean)).toEqual([['manager_cycle']]);
    for (const [id, expected] of Object.entries(flags)) expect(predicted.items.find((i) => i.hrSystemId === id)?.flags, id).toEqual(expected);
    const boss = await person('D-BOSS');
    expect(boss).toBeDefined();
    expect((await person('D-REPORT'))!.manager).not.toBeNull();
    expect([(await person('C-A'))!.manager, (await person('C-B'))!.manager].filter(Boolean)).toHaveLength(1);
    // the same things still need a look, and nothing new is written or logged
    const before = await written();
    expect((await run()).review).toBe(result.review);
    expect(await written()).toEqual(before);
  });

  it('records one person\'s failed write and carries on', async () => {
    keka.list = [...employees(), emp('F-1', { dept: 'kd-tech', reportsTo: 'T-MGR' }), emp('F-2', { dept: 'kd-tech', reportsTo: 'T-MGR' })];
    const ctx = await admin();
    let tripped = false;
    const db = new Proxy(ctx.db, {
      get(target, key) {
        if (key === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            if (!tripped && stmts.length > 9) { // a person's create, not the run's one read
              tripped = true;
              throw new Error('boom');
            }
            return target.batch(stmts);
          };
        }
        const v = Reflect.get(target, key) as unknown;
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    const result = await importKekaPeople({ ...ctx, db });
    expect(result).toMatchObject({ created: 1, failed: 1 });
    expect(result.items.filter((i) => i.flags.includes('failed'))).toMatchObject([{ hrSystemId: 'F-1', action: 'review' }]);
    expect(await person('F-1')).toBeUndefined();
    expect(await rows(`SELECT status FROM pilot_keka_event WHERE hr_system_id = 'F-1'`)).toEqual([{ status: 'failed' }]);
  });

  it('stops between people when its queries run out, says truncated, and the next run carries on', async () => {
    keka.list = [...employees(), ...Array.from({ length: 6 }, (_, i) => emp(`Q-${i}`, { dept: 'kd-mkt', reportsTo: 'S-MGR' }))];
    const part = await importKekaPeople(await admin(), {}, { queries: 8, subrequests: 40 });
    expect(part.truncated).toBe(true);
    expect(part.created).toBeGreaterThan(0);
    expect(part.created).toBeLessThan(6);
    const rest = await importKekaPeople(await admin());
    expect(rest.truncated).toBe(false);
    expect(part.created + rest.created).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < 6; i += 1) expect(await person(`Q-${i}`)).toBeDefined();
  });

  it('says a flagged new person is still written, and the same flag on them afterwards is not', async () => {
    keka.list = [...employees(), emp('T-LOST', { dept: 'kd-tech', reportsTo: 'GONE-MGR' })];
    const mine = async () => (await preview()).items.find((i) => i.hrSystemId === 'T-LOST');
    expect(await mine()).toMatchObject({ action: 'review', flags: ['manager_unmatched'], writes: true });
    await run();
    expect(await mine()).toMatchObject({ action: 'review', flags: ['manager_unmatched'], changes: [], writes: false });
  });
});
