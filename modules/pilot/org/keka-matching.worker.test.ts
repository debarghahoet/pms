// The owner's matching rules (29 Dec; keka-match.ts), through the preview (API-403), the import (API-413), the webhook and the open
// mismatches (API-415), with a fake Keka. A mismatch is reported or held for HR admins and blocks nobody. Also the whole manager line.
// Synthetic people only. The clock is 9 December 2026.
import { env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PilotKekaImportResult, PilotKekaMismatches, PilotKekaSyncReport, PilotKpiView } from '@pms/contracts/api';
import { WORKSPACE_ENDPOINTS } from '@pms/workspace';
import { call, createTestOrg, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { kpisEndpoints } from '../kpis/endpoints.ts';
import { pilotOrgEndpoints } from './endpoints.ts';
import { type PersonRow, planUpdate } from './keka-apply.ts';
import { resetKekaTokenCache } from './keka-client.ts';
import { parseKekaEmployee } from './keka-employee.ts';
import { asSystem, fakeKeka, type FakeKeka, KEKA_ENV, kekaEmployee } from './keka-fakes.ts';
import { matchKekaPerson, type MatchPerson } from './keka-match.ts';
import { ingestKekaEvent } from './keka.ts';
import { createKekaClient, kekaConfig } from './keka-client.ts';

let org: TestOrg;
let keka: FakeKeka;
// the people admin's own table, through the workspace's index as the pilot reaches it; the test env has no mail settings, so no mail
const people = WORKSPACE_ENDPOINTS;

type Spec = Parameters<typeof kekaEmployee>[1];
const emp = (id: string, spec: Spec = {}) => kekaEmployee(id, { department: 'Engineering', ...spec });

const admin = async () => {
  const ctx = await org.ctx(org.admin);
  return { ...ctx, env: { ...ctx.env, ...KEKA_ENV } };
};
const preview = async () => call<PilotKekaSyncReport>(pilotOrgEndpoints, 'API-403', await admin());
const run = async () => call<PilotKekaImportResult>(pilotOrgEndpoints, 'API-413', await admin(), { body: {} });
const open = async () => call<PilotKekaMismatches>(pilotOrgEndpoints, 'API-415', await admin());
const openOf = async (hr: string) => (await open()).items.filter((i) => i.hrSystemId === hr).map((i) => i.kind).sort();
const deliver = async (id: string, eventType = 'employee.updated') => {
  const ctx = asSystem(await org.ctx(org.admin));
  return ingestKekaEvent(ctx, createKekaClient(kekaConfig(ctx.env)!), { employeeId: id, eventType });
};

interface Row {
  id: string;
  hr_system_id: string | null;
  employee_number: string | null;
  work_email: string;
  pms_employee_id: string;
  manager: string | null;
}
const COLS = `p.id, p.hr_system_id, p.employee_number, p.work_email, p.pms_employee_id,
  (SELECT m.hr_system_id FROM reporting_line rl JOIN person m ON m.id = rl.manager_person_id
    WHERE rl.person_id = p.id AND rl.kind = 'primary' AND rl.voided_at IS NULL AND rl.valid_to IS NULL) AS manager`;
const byId = async (id: string) => (await rows<Row>(`SELECT ${COLS} FROM person p WHERE p.id = ?1`, id))[0]!;
const byHr = async (hr: string) => (await rows<Row>(`SELECT ${COLS} FROM person p WHERE p.hr_system_id = ?1`, hr))[0];
const snapshot = async () =>
  Promise.all(
    ['SELECT * FROM person ORDER BY id', 'SELECT * FROM pilot_keka_mismatch ORDER BY hr_system_id, kind', 'SELECT COUNT(*) AS n FROM pilot_keka_event', 'SELECT COUNT(*) AS n FROM audit_event'].map((sql) => rows(sql)),
  );
/** Everything that says what a person can do. */
const access = async (id: string) =>
  Promise.all(
    [
      'SELECT status, suspended, work_email, exited_on FROM person WHERE id = ?1',
      'SELECT state, google_sub, bound_email FROM identity_link WHERE person_id = ?1',
      'SELECT role, state FROM role_grant WHERE person_id = ?1',
      'SELECT manager_person_id, valid_to, voided_at FROM reporting_line WHERE person_id = ?1',
    ].map((sql) => rows(sql, id)),
  );

const set = (person: TestPerson, columns: { hr?: string; code?: string }) =>
  env.DB.prepare('UPDATE person SET hr_system_id = ?1, employee_number = ?2, version = version + 1 WHERE id = ?3')
    .bind(columns.hr ?? null, columns.code ?? null, person.id)
    .run();

/** The people here, made as an admin makes them, and Keka's records for them. */
const here: Record<string, TestPerson> = {};
async function make(label: string, columns: { hr?: string; code?: string } = {}, extra: Record<string, unknown> = {}): Promise<TestPerson> {
  const email = `${label}@synthetic.example`;
  const made = await call<{ personId: string }>(people, 'API-305', await org.ctx(org.admin), { body: { workEmail: email, displayName: label, ...extra } });
  const person = { id: made.personId, ref: (await rows<{ ref: string }>('SELECT ref FROM person_ref WHERE person_id = ?1', made.personId))[0]!.ref, email };
  await set(person, columns);
  here[label] = person;
  return person;
}

function records(): Record<string, unknown>[] {
  const mail = (label: string) => here[label]!.email;
  return [
    emp('K-FILL', { email: mail('fill'), code: 'C-FILL' }),
    emp('K-SAME', { email: mail('same'), code: 'C-SAME' }),
    emp('K-DIFF', { email: mail('diff'), code: 'C-DIFF-KEKA' }),
    emp('K-TAKEN', { email: mail('taken'), code: 'C-HOLDER' }),
    emp('K-MAIL', { email: 'changed@synthetic.example', code: 'C-MAIL' }),
    emp('K-LINKFILL', { email: mail('linkfill'), code: 'C-LINKFILL' }),
    emp('K-LINKSAME', { email: mail('linksame'), code: 'C-LINKSAME' }),
    emp('K-CODEDIFF', { email: mail('codediff'), code: 'C-CODEDIFF-KEKA' }),
    emp('K-BYCODE', { email: 'other.address@synthetic.example', code: 'C-HOLDER' }),
    emp('K-NEW', { code: 'C-NEW' }),
    emp('K-NOCODE', { code: null }),
    emp('K-PERSONAL', { email: 'someone@elsewhere.test', code: 'C-PERSONAL' }),
  ];
}
const feed = (list: Record<string, unknown>[]) => {
  keka.list = list;
  for (const e of list) keka.employees.set(String(e.id), e);
};

/** What is open after the first import, by Keka id. */
const EXPECTED: Record<string, string[]> = {
  'K-DIFF': ['company_code_differs'],
  'K-TAKEN': ['company_code_taken'],
  'K-MAIL': ['email_differs'],
  'K-CODEDIFF': ['email_matches_code_differs'],
  'K-BYCODE': ['code_matches_email_differs'],
  'K-NOCODE': ['no_company_code_in_keka'],
  'K-PERSONAL': ['no_company_address'],
};

beforeAll(async () => {
  org = await createTestOrg();
  await env.DB.prepare(`UPDATE org_unit SET name = 'Engineering', hr_system_id = 'kd-Engineering', version = version + 1 WHERE id = ?1`).bind(org.departments.a).run();
  await make('fill', { hr: 'K-FILL' });
  await make('same', { hr: 'K-SAME', code: 'C-SAME' });
  await make('diff', { hr: 'K-DIFF', code: 'C-DIFF' });
  await make('taken', { hr: 'K-TAKEN' });
  await make('holder', { code: 'C-HOLDER' });
  await make('mailer', { hr: 'K-MAIL', code: 'C-MAIL' });
  // already in their Keka department, so linking is all the import has to do for these two
  await make('linkfill', {}, { departmentId: org.departments.a });
  await make('linksame', { code: 'C-LINKSAME' }, { departmentId: org.departments.a });
  await make('codediff', { code: 'C-CODEDIFF' });
});
beforeEach(() => {
  resetKekaTokenCache();
  keka = fakeKeka();
  keka.departments = [{ id: 'kd-Engineering', name: 'Engineering', parentId: null, isArchived: false }];
  vi.stubGlobal('fetch', keka.fetch);
  feed(records());
});
afterEach(() => vi.unstubAllGlobals());

describe('the rules themselves', () => {
  const person = (over: Partial<MatchPerson> = {}): MatchPerson => ({ id: 'p', hr_system_id: null, work_email: 'a@synthetic.example', employee_number: null, ...over });
  const match = (e: { email?: string | null; code?: string | null }, found: { byKekaId?: MatchPerson; byEmail?: MatchPerson; byCode?: MatchPerson }) =>
    matchKekaPerson(
      { id: 'K', email: e.email === undefined ? 'a@synthetic.example' : e.email, employeeNumber: e.code === undefined ? 'C' : e.code },
      { byKekaId: found.byKekaId ?? null, byEmail: found.byEmail ?? null, byCode: found.byCode ?? null },
      ['synthetic.example'],
    );

  it('matches an address outside the company domains like any other (rule 2), and says they cannot sign in', () => {
    expect(match({ email: 'a@elsewhere.test' }, { byEmail: person({ work_email: 'a@elsewhere.test' }) })).toMatchObject({ action: 'link', findings: [{ kind: 'no_company_address', personId: 'p' }] });
    expect(match({ email: 'a@elsewhere.test' }, {})).toMatchObject({ action: 'create', findings: [{ kind: 'no_company_address', personId: null }] });
    // one already linked is judged by the address they sign in with here, not Keka's
    expect(match({ email: 'a@elsewhere.test' }, { byKekaId: person({ hr_system_id: 'K', employee_number: 'C' }) })).toMatchObject({ findings: [{ kind: 'email_differs' }] });
    expect(match({ email: 'a@elsewhere.test' }, { byCode: person({ id: 'h', employee_number: 'C' }) })).toMatchObject({ action: 'held', reason: 'code_matches_email_differs' });
  });

  it('holds an address of someone linked to another record, and links one with a code when Keka has none', () => {
    expect(match({}, { byEmail: person({ hr_system_id: 'OTHER' }) })).toMatchObject({ action: 'held', reason: 'email_linked_elsewhere' });
    expect(match({ code: null }, { byEmail: person({ employee_number: 'C' }) })).toMatchObject({ action: 'link', fillCode: null, findings: [{ kind: 'no_company_code_in_keka' }] });
  });

  it('links without filling a code someone else holds', () => {
    expect(match({}, { byEmail: person(), byCode: person({ id: 'h', employee_number: 'C' }) })).toMatchObject({ action: 'link', fillCode: null, findings: [{ kind: 'company_code_taken', personId: 'p' }] });
  });
});

describe('every case, through the preview and the import', () => {
  it('previews each in counts and writes nothing', async () => {
    const before = await snapshot();
    const report = await preview();
    expect(Object.fromEntries((report.matching ?? []).map((m) => [m.kind, m.count]))).toEqual(Object.fromEntries(Object.values(EXPECTED).map(([kind]) => [kind, 1])));
    expect(report.items.find((i) => i.hrSystemId === 'K-FILL')).toMatchObject({ action: 'update', changes: expect.arrayContaining(['companyCode']), writes: true });
    // matched by address: a link, whether or not the company code is filled with it
    expect(report.items.find((i) => i.hrSystemId === 'K-LINKFILL')).toMatchObject({ action: 'link', changes: ['companyCode'], writes: true });
    expect(report.items.find((i) => i.hrSystemId === 'K-LINKSAME')).toMatchObject({ action: 'link', changes: [], writes: true });
    expect(report.people?.link).toBe(2);
    expect(await snapshot()).toEqual(before);
  });

  it('applies the safe ones, holds the rest and keeps what needs a look', async () => {
    const held = here.codediff!;
    const kpi = await call<{ id: string }>(kpisEndpoints, 'API-372', await org.ctx(held), { body: { personId: held.id, title: 'Held person KPI' } });
    const mine = async () => call<PilotKpiView>(kpisEndpoints, 'API-370', await org.ctx(held));
    const [kpisBefore, heldBefore, holderBefore] = [await mine(), await access(held.id), await access(here.holder!.id)];

    expect(await run()).toMatchObject({ failed: 0, created: 1, linked: 2 });

    // 1. linked
    expect((await byId(here.fill!.id)).employee_number).toBe('C-FILL');
    expect((await byId(here.same!.id)).employee_number).toBe('C-SAME');
    expect((await byId(here.diff!.id)).employee_number).toBe('C-DIFF');
    expect((await byId(here.taken!.id)).employee_number).toBeNull();
    expect((await byId(here.mailer!.id)).work_email).toBe('mailer@synthetic.example');
    // 2. matched by address
    expect(await byId(here.linkfill!.id)).toMatchObject({ hr_system_id: 'K-LINKFILL', employee_number: 'C-LINKFILL' });
    expect(await byId(here.linksame!.id)).toMatchObject({ hr_system_id: 'K-LINKSAME', employee_number: 'C-LINKSAME' });
    expect(await byId(held.id)).toMatchObject({ hr_system_id: null, employee_number: 'C-CODEDIFF' });
    // 3. the code alone
    expect(await byHr('K-BYCODE')).toBeUndefined();
    expect((await byId(here.holder!.id)).hr_system_id).toBeNull();
    expect(await rows(`SELECT 1 FROM person WHERE work_email = 'other.address@synthetic.example'`)).toEqual([]);
    // 4 and 5. new
    expect(await byHr('K-NEW')).toMatchObject({ employee_number: 'C-NEW', pms_employee_id: expect.stringMatching(/^PMS-\d{5}$/) });
    expect(await byHr('K-NOCODE')).toMatchObject({ employee_number: null, pms_employee_id: expect.stringMatching(/^PMS-\d{5}$/) });
    expect(await byHr('K-PERSONAL')).toMatchObject({ work_email: 'someone@elsewhere.test', employee_number: 'C-PERSONAL' });

    for (const [hr, kinds] of Object.entries(EXPECTED)) expect(await openOf(hr), hr).toEqual(kinds);
    const list = await open();
    expect(list.total).toBe(Object.keys(EXPECTED).length);
    expect(list.items.find((i) => i.hrSystemId === 'K-CODEDIFF')).toMatchObject({ personId: held.id, personName: 'codediff', kekaCode: 'C-CODEDIFF-KEKA' });
    expect(list.items.find((i) => i.hrSystemId === 'K-NOCODE')?.personId).toBe((await byHr('K-NOCODE'))!.id);

    // the held person and the holder keep everything they had
    expect(await access(held.id)).toEqual(heldBefore);
    expect(await access(here.holder!.id)).toEqual(holderBefore);
    expect(await mine()).toEqual(kpisBefore);
    expect(kpi.id).toBeTruthy();
    expect(await rows(`SELECT 1 FROM pilot_notification WHERE kind LIKE '%keka%'`)).toEqual([]);
  });

  it('writes nothing the second time', async () => {
    const before = await snapshot();
    expect(await run()).toMatchObject({ created: 0, linked: 0, updated: 0, failed: 0 });
    expect(await snapshot()).toEqual(before);
  });

  it('shows the open ones to admins only', async () => {
    for (const who of [org.managerA, org.head, here.codediff!]) {
      const ctx = await org.ctx(who);
      await expect(call(pilotOrgEndpoints, 'API-415', ctx)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('clears one an admin fixes, and one a later run no longer finds', async () => {
    const fix = async (person: TestPerson, companyCode: string) => {
      const ctx = await org.ctx(org.admin);
      await call(people, 'API-306', { ...ctx, env: { ...ctx.env, PRODUCT: 'pilot' } }, { params: { id: person.id }, body: { companyCode } });
    };
    await fix(here.diff!, 'C-DIFF-KEKA');
    expect(await openOf('K-DIFF')).toEqual([]);
    await fix(here.holder!, 'C-HOLDER-2');
    expect([await openOf('K-TAKEN'), await openOf('K-BYCODE')]).toEqual([[], []]);
    await fix(here.codediff!, 'C-CODEDIFF-KEKA');
    expect(await openOf('K-CODEDIFF')).toEqual([]);

    // gone from Keka, and fixed in Keka
    feed([...records().filter((e) => !['K-PERSONAL', 'K-MAIL'].includes(String(e.id))), emp('K-MAIL', { email: here.mailer!.email, code: 'C-MAIL' })]);
    await run();
    expect([await openOf('K-PERSONAL'), await openOf('K-MAIL')]).toEqual([[], []]);
    expect(await byId(here.codediff!.id)).toMatchObject({ hr_system_id: 'K-CODEDIFF' });
    expect((await byId(here.taken!.id)).employee_number).toBe('C-HOLDER');
  });
});

describe('the webhook follows the same rules', () => {
  it('holds a mismatched code, keeps it for HR, and does not deactivate the person when Keka says relieved', async () => {
    const who = await make('hook', { code: 'C-HOOK' });
    feed([emp('K-HOOK', { email: who.email, code: 'C-HOOK-KEKA' })]);
    const before = await access(who.id);
    expect((await deliver('K-HOOK', 'employee.added')).status).toBe('needs_review');
    expect(await openOf('K-HOOK')).toEqual(['email_matches_code_differs']);
    keka.employees.set('K-HOOK', emp('K-HOOK', { email: who.email, code: 'C-HOOK-KEKA', relieved: true }));
    expect((await deliver('K-HOOK', 'employee.exited')).status).toBe('needs_review');
    expect(await access(who.id)).toEqual(before);

    keka.employees.set('K-HOOK', emp('K-HOOK', { email: who.email, code: 'C-HOOK' }));
    expect((await deliver('K-HOOK', 'employee.added')).status).toBe('applied');
    expect(await openOf('K-HOOK')).toEqual([]);
    expect((await byId(who.id)).hr_system_id).toBe('K-HOOK');
  });

  it('creates a new member with their company code, and keeps a report-only finding', async () => {
    feed([emp('K-HOOKNEW', { code: null })]);
    await deliver('K-HOOKNEW', 'employee.added');
    expect(await byHr('K-HOOKNEW')).toBeDefined();
    expect(await openOf('K-HOOKNEW')).toEqual(['no_company_code_in_keka']);
  });
});

describe('the whole line above a member', () => {
  /** A member, three above them outside the pilot's departments, and a loop above another member. */
  const line = () => [
    emp('K-LEAF', { reportsTo: 'K-UP1' }),
    emp('K-UP1', { department: 'Elsewhere', reportsTo: 'K-UP2' }),
    emp('K-UP2', { department: 'Elsewhere', reportsTo: 'K-UP3' }),
    emp('K-UP3', { department: 'Elsewhere' }),
    emp('K-LOOPED', { reportsTo: 'K-L1' }),
    emp('K-L1', { department: 'Elsewhere', reportsTo: 'K-L2' }),
    emp('K-L2', { department: 'Elsewhere', reportsTo: 'K-L1' }),
  ];

  it('is brought in to the top, managers first, and a loop is cut and flagged', async () => {
    feed(line());
    const report = await preview();
    expect(report.managersFromOutside).toBe(5);
    const result = await run();
    expect(result).toMatchObject({ failed: 0, created: 7 - 1 });
    expect([(await byHr('K-LEAF'))!.manager, (await byHr('K-UP1'))!.manager, (await byHr('K-UP2'))!.manager, (await byHr('K-UP3'))!.manager]).toEqual(['K-UP1', 'K-UP2', 'K-UP3', null]);
    expect(await rows(`SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`, (await byHr('K-UP3'))!.id, (await byHr('K-LEAF'))!.id)).toEqual([{ depth: 3 }]);
    expect(result.items.filter((i) => i.flags.includes('manager_cycle'))).toHaveLength(1);
    expect([(await byHr('K-L1'))!.manager, (await byHr('K-L2'))!.manager].filter(Boolean)).toHaveLength(1);
    const before = await snapshot();
    await run();
    expect(await snapshot()).toEqual(before);
  });

  it('takes the events of a manager above the teams', async () => {
    feed([...line(), emp('K-UP2', { department: 'Elsewhere', reportsTo: 'K-UP3', title: 'Director' })]);
    keka.employees.set('K-UP2', emp('K-UP2', { department: 'Elsewhere', reportsTo: 'K-NOT-HERE' }));
    expect((await deliver('K-UP2')).status).toBe('needs_review');
    const [event] = await rows<{ details_json: string }>(`SELECT details_json FROM pilot_keka_event WHERE hr_system_id = 'K-UP2' ORDER BY rowid DESC LIMIT 1`);
    expect(JSON.parse(event!.details_json).flags).toEqual(['manager_unmatched']);
    keka.employees.set('K-UP2', emp('K-UP2', { department: 'Elsewhere', reportsTo: 'K-LEAFLESS' }));
    feed([emp('K-STRANGER', { department: 'Elsewhere' })]);
    expect((await deliver('K-STRANGER', 'employee.added')).summary).toMatch(/Outside the pilot/);
  });
});

describe('staging, where the Keka people are masked', () => {
  // what the masking tool leaves: a generic address at example.test and, when there was a code, an STG- one
  const mask = async (label: string, hr: string, code: string | null) => {
    const person = await make(label, {}, { departmentId: org.departments.a });
    await env.DB.prepare('UPDATE person SET hr_system_id = ?1, employee_number = ?2, work_email = ?3, version = version + 1 WHERE id = ?4')
      .bind(hr, code, `${label}@example.test`, person.id)
      .run();
    return person;
  };
  const onStaging = async () => {
    const ctx = await admin();
    return { ...ctx, env: { ...ctx.env, ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: 'p'.repeat(32), KEKA_ON_WITH_PERSONA: 'import-only' } };
  };
  const masked = () => [
    emp('K-MASK', { email: 'kept.out@synthetic.example', code: 'C-KEPT-OUT' }),
    emp('K-MASKBARE', { email: 'kept.out.too@synthetic.example', code: 'C-KEPT-OUT-TOO' }),
  ];

  it('reports and stores nothing Keka says about them, and fills no code', async () => {
    const coded = await mask('tech.member.01', 'K-MASK', 'STG-0001');
    const bare = await mask('tech.member.02', 'K-MASKBARE', null);
    feed(masked());
    const report = await call<PilotKekaSyncReport>(pilotOrgEndpoints, 'API-403', await onStaging());
    for (const hr of ['K-MASK', 'K-MASKBARE']) expect(report.items.find((i) => i.hrSystemId === hr)?.action ?? 'unchanged', hr).toBe('unchanged');
    expect(report.matching ?? []).toEqual([]);
    await call(pilotOrgEndpoints, 'API-413', await onStaging(), { body: {} });
    expect([await openOf('K-MASK'), await openOf('K-MASKBARE')]).toEqual([[], []]);
    expect(await byId(coded.id)).toMatchObject({ employee_number: 'STG-0001', work_email: 'tech.member.01@example.test' });
    expect((await byId(bare.id)).employee_number).toBeNull();
  });

  it('still reports the same differences on a build without persona sign-in', async () => {
    feed(masked());
    await run();
    expect(await openOf('K-MASK')).toEqual(['company_code_differs', 'email_differs', 'no_company_address']);
  });

  it('never gives anyone a company code in the persona namespace from Keka', async () => {
    const person = await make('persona.code', { hr: 'K-PERSONACODE' });
    feed([emp('K-PERSONACODE', { email: person.email, code: 'SYN-T107' })]);
    await run();
    expect((await byId(person.id)).employee_number).toBeNull();
  });
});

describe('filling a company code', () => {
  it('leaves the code empty, and fails nothing, when someone else is given it between the read and the write', async () => {
    const person = await make('racer', { hr: 'K-RACE' });
    const other = await make('rival');
    const [row] = await rows<PersonRow>('SELECT id, status, suspended, hr_system_id, work_email, employee_number, department_id FROM person WHERE id = ?1', person.id);
    const plan = await planUpdate(await admin(), parseKekaEmployee(emp('K-RACE', { email: person.email, code: 'C-RACE' }))!, row!, {
      match: { fillCode: 'C-RACE', findings: [] },
      departments: [],
      overrides: new Map(),
      holdsWork: false,
      currentManager: null,
      manager: null,
      wouldCycle: () => false,
    });
    await set(other, { code: 'C-RACE' });
    await env.DB.batch([...plan.changes]);
    expect((await byId(person.id)).employee_number).toBeNull();
    expect((await byId(other.id)).employee_number).toBe('C-RACE');
  });
});
