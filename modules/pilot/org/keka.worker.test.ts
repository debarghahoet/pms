// The Keka integration: the token client, applying an employee's current state (create, update, override, exit, the last
// admin), and the dry-run sync report. Synthetic people only; Keka is a fake behind `fetch`.
import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PilotKekaEventItem, PilotKekaSyncReport } from '@pms/contracts/api';
import { addDepartment, call, createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { managerUpdateStmts } from './assign.ts';
import { pilotOrgEndpoints } from './endpoints.ts';
import { ingestKekaEvent, replayKekaEvent } from './keka.ts';
import { createKekaClient, kekaConfig, KekaError, resetKekaTokenCache } from './keka-client.ts';
import { kekaWebhookEnabled } from './keka-webhook.ts';
import { asSystem, fakeKeka, type FakeKeka, KEKA_ENV, kekaEmployee } from './keka-fakes.ts';
import { previewKekaSync } from './keka-sync.ts';

let org: TestOrg;
let deptA: string;
let deptB: string;

const config = () => {
  const c = kekaConfig(KEKA_ENV);
  if (c === null) throw new Error('config');
  return c;
};

beforeAll(async () => {
  org = await createTestOrg();
  deptA = org.departments.a;
  deptB = org.departments.b;
  await env.DB.batch([
    env.DB.prepare(`UPDATE org_unit SET name = 'Engineering', hr_system_id = 'kd-Engineering', version = version + 1 WHERE id = ?1`).bind(deptA),
    env.DB.prepare(`UPDATE org_unit SET name = 'Sales', hr_system_id = 'kd-Sales', version = version + 1 WHERE id = ?1`).bind(deptB),
    env.DB.prepare(`UPDATE person SET hr_system_id = 'K-MGR-A', version = version + 1 WHERE id = ?1`).bind(org.managerA.id),
    env.DB.prepare(`UPDATE person SET hr_system_id = 'K-MGR-B', version = version + 1 WHERE id = ?1`).bind(org.managerB.id),
    env.DB.prepare(`UPDATE person SET hr_system_id = 'K-HEAD', version = version + 1 WHERE id = ?1`).bind(org.head.id),
  ]);
});

beforeEach(() => resetKekaTokenCache());

async function systemCtx() {
  return asSystem(await org.ctx(org.admin));
}

async function deliver(keka: FakeKeka, eventType: string, employeeId: string) {
  return ingestKekaEvent(await systemCtx(), createKekaClient(config(), { fetch: keka.fetch }), { employeeId, eventType });
}

/**
 * Delivers an event, and runs `interfere` (another request's write) after Keka has read and decided but just before its write
 * batch (the one that holds the event row) runs: the race the in-transaction guards exist for.
 */
async function deliverRacing(keka: FakeKeka, eventType: string, employeeId: string, interfere: (ctx: Awaited<ReturnType<typeof systemCtx>>) => Promise<void>) {
  const ctx = await systemCtx();
  const sqlOf = new WeakMap<object, string>();
  const real = ctx.db;
  let fired = false;
  const db = {
    prepare(sql: string) {
      const stmt = real.prepare(sql);
      sqlOf.set(stmt, sql);
      const bind = stmt.bind.bind(stmt);
      stmt.bind = (...values: unknown[]) => {
        const bound = bind(...values);
        sqlOf.set(bound, sql);
        return bound;
      };
      return stmt;
    },
    async batch(stmts: D1PreparedStatement[]) {
      if (!fired && stmts.some((st) => (sqlOf.get(st) ?? '').includes('INSERT INTO pilot_keka_event'))) {
        fired = true;
        await interfere(ctx);
      }
      return real.batch(stmts);
    },
  } as unknown as D1Database;
  const out = await ingestKekaEvent({ ...ctx, db }, createKekaClient(config(), { fetch: keka.fetch }), { employeeId, eventType });
  expect(fired, 'the write batch ran').toBe(true);
  return out;
}
const personBy = async (hr: string) => (await rows<{ id: string; status: string; department_id: string | null; hr_system_id: string }>(`SELECT id, status, department_id, hr_system_id FROM person WHERE hr_system_id = ?1`, hr))[0];
const managerOf = async (personId: string) =>
  (await rows<{ manager_person_id: string }>(`SELECT manager_person_id FROM reporting_line WHERE person_id = ?1 AND kind = 'primary' AND voided_at IS NULL AND valid_to IS NULL ORDER BY valid_from DESC LIMIT 1`, personId))[0]?.manager_person_id;
const eventsFor = (hr: string) => rows<{ status: string; summary: string; details_json: string; event_id: string }>(`SELECT status, summary, details_json, event_id FROM pilot_keka_event WHERE hr_system_id = ?1 ORDER BY received_at, rowid`, hr);

describe('the token client', () => {
  it('asks for a token the way Keka documents, keeps it until near its end, and asks again after', async () => {
    const keka = fakeKeka();
    keka.employees.set('E1', kekaEmployee('E1'));
    let now = 1_000_000;
    const client = createKekaClient(config(), { fetch: keka.fetch, nowMs: () => now });
    await client.get('/hris/employees/E1');
    await client.get('/hris/employees/E1');
    expect(keka.tokenCount()).toBe(1);
    const form = new URLSearchParams(keka.tokenBodies[0]);
    expect(Object.fromEntries(form)).toEqual({ grant_type: 'kekaapi', scope: 'kekaapi', client_id: 'client-id-test', client_secret: 'client-secret-test', api_key: 'api-key-test' });
    expect(keka.authHeaders).toEqual(['Bearer token-1', 'Bearer token-1']);
    expect(keka.calls[1]).toBe('GET https://acme.keka.com/api/v1/hris/employees/E1');
    now += (86400 - 121) * 1000; // inside the margin: still kept
    await client.get('/hris/employees/E1');
    expect(keka.tokenCount()).toBe(1);
    now += 5_000; // past the margin: a new one
    await client.get('/hris/employees/E1');
    expect(keka.tokenCount()).toBe(2);
    expect(keka.authHeaders.at(-1)).toBe('Bearer token-2');
  });

  it('on a 401 fetches a new token once, and a second 401 is an error, not a loop', async () => {
    const keka = fakeKeka();
    keka.employees.set('E1', kekaEmployee('E1'));
    const client = createKekaClient(config(), { fetch: keka.fetch });
    await client.get('/hris/employees/E1');
    keka.queue.push({ status: 401 });
    await client.get('/hris/employees/E1');
    expect(keka.tokenCount()).toBe(2);
    expect(keka.authHeaders.at(-1)).toBe('Bearer token-2');
    keka.queue.push({ status: 401 }, { status: 401 });
    await expect(client.get('/hris/employees/E1')).rejects.toMatchObject({ code: 'unauthorized' });
    expect(keka.tokenCount()).toBe(3);
  });

  it('waits out a short 429 once, and fails a long or repeated one as retryable', async () => {
    const keka = fakeKeka();
    keka.employees.set('E1', kekaEmployee('E1'));
    const slept: number[] = [];
    const client = createKekaClient(config(), { fetch: keka.fetch, sleep: async (ms) => void slept.push(ms) });
    keka.queue.push({ status: 429, headers: { 'retry-after': '1' } });
    await client.get('/hris/employees/E1');
    expect(slept).toEqual([1000]);
    keka.queue.push({ status: 429, headers: { 'retry-after': '60' } });
    const long = await client.get('/hris/employees/E1').catch((e: unknown) => e);
    expect(long).toBeInstanceOf(KekaError);
    expect(long).toMatchObject({ code: 'rate_limited', retryable: true });
    keka.queue.push({ status: 429, headers: { 'retry-after': '1' } }, { status: 429, headers: { 'retry-after': '1' } });
    await expect(client.get('/hris/employees/E1')).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('refuses an http address and a missing credential, and never puts a credential in an error', async () => {
    expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: 'http://acme.keka.com' })).toBeNull();
    expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: 'not a url' })).toBeNull();
    expect(kekaConfig({ ...KEKA_ENV, KEKA_API_KEY: '  ' })).toBeNull();
    for (const host of ['https://acme.keka.co', 'https://keka.com', 'https://acme.keka.com.evil.test', 'https://evil.test/acme.keka.com', 'https://acme.keka.com:8443', 'https://acme.notkeka.com', 'https://127.0.0.1']) {
      expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: host }), host).toBeNull();
    }
    expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: 'https://Acme.Keka.com' })?.companyHost).toBe('acme.keka.com');
    expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: 'https://acme.keka.com/some/path?x=1' })?.companyOrigin).toBe('https://acme.keka.com');
    expect(kekaConfig({ ...KEKA_ENV, KEKA_COMPANY_URL: 'https://acme.kekademo.com' })?.tokenUrl).toBe('https://login.kekademo.com/connect/token');
    const refused = createKekaClient(config(), { fetch: (async () => new Response('{"error":"invalid_client","client_secret":"client-secret-test"}', { status: 400 })) as typeof fetch });
    const err = await refused.get('/hris/employees/E1').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'token_refused' });
    expect(JSON.stringify([String((err as Error).message), (err as Error).stack])).not.toContain('client-secret-test');
  });
});

describe('beside persona sign-in', () => {
  it('has no configuration on a build with persona sign-in, unless the company is a kekademo.com sandbox', () => {
    const persona = { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: 'a-code' };
    expect(kekaConfig({ ...KEKA_ENV, ...persona })).toBeNull();
    expect(kekaConfig({ ...KEKA_ENV, ...persona, KEKA_COMPANY_URL: 'https://acme.kekademo.com' })?.tokenUrl).toBe('https://login.kekademo.com/connect/token');
    expect(kekaConfig({ ...KEKA_ENV, ENVIRONMENT: 'production' })).not.toBeNull();
    expect(kekaConfig({ ...KEKA_ENV, ENVIRONMENT: 'staging' })).not.toBeNull(); // no access code: no persona sign-in
    expect(kekaConfig({ ...KEKA_ENV, ...persona, PERSONA_ACCESS_CODE: '  ' })).not.toBeNull();
  });

  it('opens only for an admin run on staging, when told to in exactly those words', async () => {
    const persona = { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: 'a-code' };
    const open = { ...KEKA_ENV, ...persona, KEKA_ON_WITH_PERSONA: 'import-only' };
    expect(kekaConfig(open, 'admin_import')).not.toBeNull();
    // the webhook and the replay ask for the ordinary configuration
    expect(kekaConfig(open)).toBeNull();
    expect(kekaWebhookEnabled({ ...open, KEKA_WEBHOOK_KEY: 'k'.repeat(40) })).toBe(false);
    for (const value of [undefined, '', 'true', 'Import-Only', 'import only']) expect(kekaConfig({ ...open, KEKA_ON_WITH_PERSONA: value }, 'admin_import'), String(value)).toBeNull();

    expect(kekaConfig({ ...open, KEKA_ON_WITH_PERSONA: 'import-only\n' }, 'admin_import')).not.toBeNull();
    // production has no persona sign-in to open: the var changes nothing there
    const production = { ...open, ENVIRONMENT: 'production', KEKA_WEBHOOK_KEY: 'k'.repeat(40) };
    const without = { ...production, KEKA_ON_WITH_PERSONA: undefined };
    for (const use of ['any', 'admin_import'] as const) expect(kekaConfig(production, use)).toEqual(kekaConfig(without, use));
    expect(kekaWebhookEnabled(production)).toBe(true);

    const keka = fakeKeka();
    const admin = { ...(await org.ctx(org.admin)), env: open };
    expect((await previewKekaSync(admin, { fetch: keka.fetch })).dryRun).toBe(true);
    await expect(previewKekaSync({ ...admin, env: { ...KEKA_ENV, ...persona } }, { fetch: keka.fetch })).rejects.toMatchObject({ details: { refusal: 'keka_not_configured' } });
    await env.DB.prepare(
      `INSERT INTO pilot_keka_event (id, event_id, event_type, hr_system_id, status, summary, details_json, received_at, processed_at)
       VALUES ('00000000-0000-4000-8000-0000000000e1', 'keka:e1', 'employee.updated', 'K-REPLAY', 'failed', 's', '{}', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
    ).run();
    await expect(replayKekaEvent(admin, '00000000-0000-4000-8000-0000000000e1', { fetch: keka.fetch })).rejects.toMatchObject({ details: { refusal: 'keka_not_configured' } });
  });
});

describe('where the token goes', () => {
  it('never follows a redirect, and treats a 3xx as an error that does not retry', async () => {
    const seen: RequestInit[] = [];
    const redirecting = (async (url: string | URL | Request, init?: RequestInit) => {
      seen.push(init ?? {});
      if (String(url).includes('/connect/token')) return Response.json({ access_token: 't', expires_in: 3600 });
      return new Response(null, { status: 302, headers: { location: 'https://evil.test/' } });
    }) as typeof fetch;
    const client = createKekaClient(config(), { fetch: redirecting });
    const err = await client.get('/hris/employees/E1').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'redirected', status: 302 });
    expect((err as KekaError).retryable).toBe(false);
    expect(seen.every((i) => i.redirect === 'manual' && i.signal instanceof AbortSignal)).toBe(true);
    expect(seen).toHaveLength(2); // the token, then one call: nothing was sent on
  });

  it('keeps a 403 as its own, not retryable, error', async () => {
    const keka = fakeKeka();
    keka.queue.push({ status: 403 });
    const err = await createKekaClient(config(), { fetch: keka.fetch }).get('/hris/employees/E1').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'forbidden', status: 403 });
    expect((err as KekaError).retryable).toBe(false);
  });
});

describe('applying an employee', () => {
  it('creates a new employee who can sign in, with department, manager and one system audit', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Engineering', reportsTo: 'K-MGR-A', name: 'New Joiner One' }));
    const out = await deliver(keka, 'Employee Added', 'K-100');
    expect(out).toMatchObject({ status: 'applied', ignored: false });
    const p = await personBy('K-100');
    expect(p).toMatchObject({ status: 'active', department_id: deptA });
    expect(await managerOf(p!.id)).toBe(org.managerA.id);
    // the way sign-in finds people: a person_ref, an unbound identity link and an open employment period
    expect((await rows(`SELECT 1 FROM person_ref WHERE person_id = ?1`, p!.id)).length).toBe(1);
    expect((await rows(`SELECT 1 FROM identity_link WHERE person_id = ?1 AND state = 'unbound'`, p!.id)).length).toBe(1);
    expect((await rows(`SELECT 1 FROM employment_period WHERE person_id = ?1 AND exited_on IS NULL`, p!.id)).length).toBe(1);
    const audits = await rows<{ actor_type: string; actor_person_ref: string | null; session_id_hash: string | null; basis: string | null }>(
      `SELECT actor_type, actor_person_ref, session_id_hash, basis FROM audit_event WHERE action = 'pilot.keka.ingest' AND subject_person_ref = (SELECT ref FROM person_ref WHERE person_id = ?1)`,
      p!.id,
    );
    expect(audits).toEqual([{ actor_type: 'system', actor_person_ref: null, session_id_hash: null, basis: null }]);
    const [ev] = await eventsFor('K-100');
    expect(ev).toMatchObject({ status: 'applied' });
  });

  it('is idempotent: the same event again changes nothing', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    const before = await rows(`SELECT 1 FROM person`);
    const again = await deliver(keka, 'employee.added', 'K-100');
    expect(again).toMatchObject({ status: 'applied', summary: 'Already up to date.' });
    expect((await rows(`SELECT 1 FROM person`)).length).toBe(before.length);
    expect((await rows(`SELECT 1 FROM reporting_line WHERE person_id = ?1 AND voided_at IS NULL AND valid_to IS NULL`, (await personBy('K-100'))!.id)).length).toBe(1);
  });

  it('moves department and manager on an update', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Sales', reportsTo: 'K-MGR-B' }));
    const out = await deliver(keka, 'EMPLOYEE_UPDATED', 'K-100');
    expect(out.status).toBe('applied');
    const p = (await personBy('K-100'))!;
    expect(p.department_id).toBe(deptB);
    expect(await managerOf(p.id)).toBe(org.managerB.id);
    const chain = await rows<{ ancestor_id: string }>(`SELECT ancestor_id FROM org_ancestor WHERE descendant_id = ?1`, p.id);
    expect(chain.map((r) => r.ancestor_id)).toEqual(expect.arrayContaining([p.id, org.managerB.id, org.head.id]));
    expect(chain.map((r) => r.ancestor_id)).not.toContain(org.managerA.id);
  });

  it('skips a field an admin overrode, keeps Keka\'s value beside it, and says so', async () => {
    const keka = fakeKeka();
    const p = (await personBy('K-100'))!;
    await call(pilotOrgEndpoints, 'API-397', await org.ctx(org.admin), { params: { personId: p.id }, body: { managerId: org.managerA.id, overrideReason: 'manual' } });
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Sales', reportsTo: 'K-MGR-B' }));
    const out = await deliver(keka, 'employee.updated', 'K-100');
    expect(out).toMatchObject({ status: 'skipped_override' });
    expect(await managerOf(p.id)).toBe(org.managerA.id);
    const [o] = await rows<{ keka_value: string }>(`SELECT keka_value FROM pilot_org_override WHERE person_id = ?1 AND field = 'manager'`, p.id);
    expect(o?.keka_value).toBe('K-MGR-B');
    const [ev] = (await eventsFor('K-100')).slice(-1);
    expect(JSON.parse(ev!.details_json)).toMatchObject({ skippedOverrides: ['manager'] });
  });

  it('flags a manager we do not have, and brings in nobody from a department outside the pilot', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-110', kekaEmployee('K-110', { department: 'Engineering', reportsTo: 'K-NOBODY' }));
    keka.employees.set('K-111', kekaEmployee('K-111', { department: 'Underwater Basket Weaving', reportsTo: 'K-MGR-A' }));
    const depts = (await rows(`SELECT 1 FROM org_unit WHERE kind = 'department'`)).length;
    const a = await deliver(keka, 'employee.added', 'K-110');
    const b = await deliver(keka, 'employee.added', 'K-111');
    expect(a.status).toBe('needs_review');
    expect(b).toMatchObject({ status: 'applied', summary: "Outside the pilot's departments: nothing changed." });
    const pa = (await personBy('K-110'))!;
    expect(await managerOf(pa.id)).toBeUndefined();
    expect(await personBy('K-111')).toBeUndefined();
    expect((await rows(`SELECT 1 FROM org_unit WHERE kind = 'department'`)).length).toBe(depts);
    expect(JSON.parse((await eventsFor('K-110'))[0]!.details_json).flags).toEqual(['manager_unmatched']);
    expect(JSON.parse((await eventsFor('K-111'))[0]!.details_json)).toEqual({ outOfScope: true, kind: 'added' });
    // an update that names an unknown manager changes nothing and flags it
    keka.employees.set('K-110', kekaEmployee('K-110', { department: 'Engineering', reportsTo: 'K-STILL-NOBODY' }));
    expect((await deliver(keka, 'employee.updated', 'K-110')).status).toBe('needs_review');
  });

  it('does not make a cycle', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-520', kekaEmployee('K-520', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'employee.added', 'K-520');
    // Keka now says Manager A reports to the person who reports to Manager A
    keka.employees.set('K-MGR-A', kekaEmployee('K-MGR-A', { email: org.managerA.email, department: 'Engineering', reportsTo: 'K-520' }));
    const out = await deliver(keka, 'employee.updated', 'K-MGR-A');
    expect(out.status).toBe('needs_review');
    expect(await managerOf(org.managerA.id)).toBe(org.head.id);
  });

  it('links a person by work address only when they have no Keka id, and never re-links', async () => {
    const keka = fakeKeka();
    const [row] = await rows<{ id: string }>(`SELECT id FROM person WHERE work_email = ?1`, org.reportB1.email);
    keka.employees.set('K-200', kekaEmployee('K-200', { email: org.reportB1.email, department: 'Sales', reportsTo: 'K-MGR-B' }));
    expect((await deliver(keka, 'employee.added', 'K-200')).status).toBe('applied');
    expect((await personBy('K-200'))!.id).toBe(row!.id);
    // now linked to K-200: a different Keka id with the same address is refused
    keka.employees.set('K-201', kekaEmployee('K-201', { email: org.reportB1.email, department: 'Sales' }));
    const clash = await deliver(keka, 'employee.added', 'K-201');
    expect(clash.status).toBe('needs_review');
    expect(await personBy('K-201')).toBeUndefined();
    expect((await personBy('K-200'))!.id).toBe(row!.id);
  });

  it('adds someone whose address is outside the company domains, who cannot sign in yet', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-300', kekaEmployee('K-300', { email: 'someone@elsewhere.test', department: 'Engineering' }));
    const out = await deliver(keka, 'employee.added', 'K-300');
    expect(out.status).not.toBe('failed');
    expect(await personBy('K-300')).toBeDefined();
    expect(await rows(`SELECT kind FROM pilot_keka_mismatch WHERE hr_system_id = 'K-300' AND kind = 'no_company_address'`)).toHaveLength(1);
  });

  it('holds a department move that would strand a pod', async () => {
    const keka = fakeKeka();
    const ctx = await org.ctx(org.admin);
    const { pod } = await call<{ pod: { id: string } }>(pilotOrgEndpoints, 'API-391', ctx, { body: { departmentId: deptB, name: 'Pod One' } });
    const p = (await personBy('K-100'))!;
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: p.id }, body: { podId: pod.id } });
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    const out = await deliver(keka, 'employee.updated', 'K-100');
    expect(out.status).toBe('needs_review');
    const [ev] = (await eventsFor('K-100')).slice(-1);
    expect(JSON.parse(ev!.details_json).flags).toEqual(['department_move_blocked']);
    expect((await personBy('K-100'))!.department_id).toBe(deptB);
  });

  it('keeps a skipped department in a form "Reset to Keka" can apply', async () => {
    const keka = fakeKeka();
    const ctx = await org.ctx(org.admin);
    await env.DB.prepare(`UPDATE person SET hr_system_id = 'K-RA2', version = version + 1 WHERE id = ?1`).bind(org.reportA2.id).run();
    // the admin's own choice, a real move (Assign stamps an override only on a field it changes)
    const ops = await addDepartment('Operations');
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: org.reportA2.id }, body: { departmentId: ops } });
    keka.employees.set('K-RA2', kekaEmployee('K-RA2', { email: org.reportA2.email, department: 'Sales' }));
    expect((await deliver(keka, 'employee.updated', 'K-RA2')).status).toBe('skipped_override');
    const [o] = await rows<{ keka_value: string }>(`SELECT keka_value FROM pilot_org_override WHERE person_id = ?1 AND field = 'department'`, org.reportA2.id);
    expect(o?.keka_value).toBe('Sales');
    const reset = await call<{ appliedKeka: boolean }>(pilotOrgEndpoints, 'API-398', ctx, { params: { personId: org.reportA2.id }, body: { field: 'department', applyKeka: true } });
    expect(reset.appliedKeka).toBe(true);
    expect((await personBy('K-RA2'))!.department_id).toBe(deptB);
  });

  it('does not treat names on every object as event types', async () => {
    const keka = fakeKeka();
    for (const t of ['constructor', 'Constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(await deliver(keka, t, 'K-100'), t).toMatchObject({ status: 'needs_review', ignored: true });
    }
    expect(keka.calls).toEqual([]);
  });

  it('records an event type it does not know as ignored, without asking Keka', async () => {
    const keka = fakeKeka();
    const out = await deliver(keka, 'Employee Birthday', 'K-100');
    expect(out).toMatchObject({ status: 'needs_review', ignored: true });
    expect(keka.calls).toEqual([]);
    const [ev] = (await eventsFor('K-100')).slice(-1);
    expect(JSON.parse(ev!.details_json)).toMatchObject({ ignored: true });
    expect(ev!.summary.startsWith('Ignored:')).toBe(true);
  });
});

describe('the department, read where Keka documents it (groups[])', () => {
  const withGroups = (id: string, groups: unknown[]) => ({ ...kekaEmployee(id), groups });

  it('finds it among groups of other kinds by Keka id only, whatever the title and the integer type', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-G1', withGroups('K-G1', [{ id: 'g-1', title: 'Pune', groupType: 3 }, { id: 'kd-Sales', title: 'Whatever Keka calls it', groupType: 7 }]));
    // a same-named department under another unit is not ours: nothing is brought in by its name
    keka.employees.set('K-G2', withGroups('K-G2', [{ id: 'kd-sws', title: 'Engineering', groupType: 1 }]));
    expect(await deliver(keka, 'Employee Added', 'K-G1')).toMatchObject({ status: 'applied' });
    expect(await deliver(keka, 'Employee Added', 'K-G2')).toMatchObject({ summary: "Outside the pilot's departments: nothing changed." });
    expect((await personBy('K-G1'))!.department_id).toBe(deptB);
    expect(await personBy('K-G2')).toBeUndefined();
  });

  it('flags department_unreadable, instead of "up to date", when two of the pilot\'s departments are named', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-G4', withGroups('K-G4', [{ id: 'kd-Engineering', title: 'Engineering' }, { id: 'kd-Sales', title: 'Sales' }]));
    expect(await deliver(keka, 'Employee Added', 'K-G4')).toMatchObject({ status: 'needs_review' });
    expect(JSON.parse((await eventsFor('K-G4'))[0]!.details_json).flags).toEqual(['department_unreadable']);
    expect((await personBy('K-G4'))!.department_id).toBeNull();
  });

  it('moves a person whose department changed in Keka, and leaves it when they move outside the pilot', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-G6', withGroups('K-G6', [{ id: 'kd-Engineering', title: 'Engineering' }]));
    await deliver(keka, 'Employee Added', 'K-G6');
    keka.employees.set('K-G6', withGroups('K-G6', [{ id: 'kd-Sales', title: 'Sales' }]));
    expect(await deliver(keka, 'Employee Updated', 'K-G6')).toMatchObject({ status: 'applied', summary: 'Applied department.' });
    expect((await personBy('K-G6'))!.department_id).toBe(deptB);
    keka.employees.set('K-G6', withGroups('K-G6', [{ id: 'kd-sws', title: 'Engineering' }]));
    expect(await deliver(keka, 'Employee Updated', 'K-G6')).toMatchObject({ status: 'applied', summary: 'Already up to date.' });
    expect((await personBy('K-G6'))!.department_id).toBe(deptB);
  });
});

describe('who the webhook brings in', () => {
  it('creates no one who is not a member: an intern, or a joiner under three months', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-OS1', kekaEmployee('K-OS1', { department: 'Engineering', workerType: 2 }));
    keka.employees.set('K-OS2', kekaEmployee('K-OS2', { department: 'Engineering', joined: '2026-12-01' }));
    for (const id of ['K-OS1', 'K-OS2']) {
      expect(await deliver(keka, 'Employee Added', id), id).toMatchObject({ status: 'applied', summary: "Outside the pilot's departments: nothing changed." });
      expect(JSON.parse((await eventsFor(id))[0]!.details_json), id).toEqual({ outOfScope: true, kind: 'added' });
      expect(await personBy(id), id).toBeUndefined();
    }
  });

  it('still applies Keka to someone already here who is not a member, without asking for their manager', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-OS3', kekaEmployee('K-OS3', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-OS3');
    keka.employees.set('K-OS3', kekaEmployee('K-OS3', { reportsTo: 'K-NOT-HERE' }));
    expect(await deliver(keka, 'Employee Updated', 'K-OS3')).toMatchObject({ status: 'applied', summary: 'Already up to date.' });
    expect((await personBy('K-OS3'))!.department_id).toBe(deptA);
  });
});

describe("an outsider's exit", () => {
  const OUTSIDE = "Outside the pilot's departments: nothing changed.";
  it.each([
    ['K-OUT-SERVING', 'employee.exited', false],
    ['K-OUT-GONE', 'employee.exited', true],
    ['K-OUT-LATE', 'employee.updated', true],
  ])('%s (%s, relieved %s) is one applied line and nothing else', async (id, event, relieved) => {
    const keka = fakeKeka();
    keka.employees.set(id, kekaEmployee(id, { department: 'Elsewhere', relieved }));
    const people = (await rows(`SELECT id FROM person`)).length;
    expect(await deliver(keka, event, id)).toMatchObject({ status: 'applied', summary: OUTSIDE });
    const events = await eventsFor(id);
    expect(events).toHaveLength(1);
    expect(JSON.parse(events[0]!.details_json)).toMatchObject({ outOfScope: true });
    expect(await rows(`SELECT id FROM person`)).toHaveLength(people);
  });

  it("is what a member who was never brought in gets too: their notice period is no one's to review", async () => {
    const keka = fakeKeka();
    keka.employees.set('K-OUT-MEMBER', kekaEmployee('K-OUT-MEMBER', { department: 'Engineering' }));
    expect(await deliver(keka, 'employee.exited', 'K-OUT-MEMBER')).toMatchObject({ status: 'applied', summary: OUTSIDE });
    expect(await personBy('K-OUT-MEMBER')).toBeUndefined();
  });
});

describe('a write that races another request', () => {
  const join = async (keka: FakeKeka, id: string, manager: string, department = 'Engineering') => {
    keka.employees.set(id, kekaEmployee(id, { department, reportsTo: manager }));
    expect((await deliver(keka, 'Employee Added', id)).status).toBe('applied');
    return (await personBy(id))!;
  };

  it('does not overwrite a manager an admin pinned after Keka read (the admin\'s override wins)', async () => {
    const keka = fakeKeka();
    const p = await join(keka, 'K-RC1', 'K-MGR-A');
    keka.employees.set('K-RC1', kekaEmployee('K-RC1', { department: 'Engineering', reportsTo: 'K-MGR-B' }));
    const out = await deliverRacing(keka, 'Employee Updated', 'K-RC1', async (ctx) => {
      await call(pilotOrgEndpoints, 'API-397', await org.ctx(org.admin), { params: { personId: p.id }, body: { managerId: org.head.id } });
      void ctx;
    });
    expect(out.status).toBe('failed'); // Keka retries against the new state
    expect(await managerOf(p.id)).toBe(org.head.id);
    const retry = await deliver(keka, 'Employee Updated', 'K-RC1');
    expect(retry.status).toBe('skipped_override');
    expect(await managerOf(p.id)).toBe(org.head.id);
  });

  it('refuses a manager who left after Keka read', async () => {
    const keka = fakeKeka();
    const p = await join(keka, 'K-RC2', 'K-MGR-A');
    await join(keka, 'K-RC3', 'K-MGR-A');
    const m = (await personBy('K-RC3'))!;
    keka.employees.set('K-RC2', kekaEmployee('K-RC2', { department: 'Engineering', reportsTo: 'K-RC3' }));
    const out = await deliverRacing(keka, 'Employee Updated', 'K-RC2', async () => {
      await env.DB.prepare(`UPDATE person SET status = 'exited', exited_on = '2025-06-01', version = version + 1 WHERE id = ?1`).bind(m.id).run();
    });
    expect(out.status).toBe('failed');
    expect(await managerOf(p.id)).toBe(org.managerA.id);
  });

  it('refuses a line that a write made a loop meanwhile', async () => {
    const keka = fakeKeka();
    const a = await join(keka, 'K-RC4', 'K-MGR-A');
    const b = await join(keka, 'K-RC5', 'K-MGR-A');
    keka.employees.set('K-RC4', kekaEmployee('K-RC4', { department: 'Engineering', reportsTo: 'K-RC5' }));
    const out = await deliverRacing(keka, 'Employee Updated', 'K-RC4', async (ctx) => {
      // an admin moves B under A, after Keka checked that A is not above B
      await env.DB.batch(managerUpdateStmts(await org.ctx(org.admin), b.id, a.id));
      void ctx;
    });
    expect(out.status).toBe('failed');
    expect(await managerOf(a.id)).toBe(org.managerA.id);
    expect(await managerOf(b.id)).toBe(a.id);
  });

  it('refuses a department move when a pin, or a headship, appeared after Keka read', async () => {
    const keka = fakeKeka();
    const p = await join(keka, 'K-RC6', 'K-MGR-A');
    keka.employees.set('K-RC6', kekaEmployee('K-RC6', { department: 'Sales', reportsTo: 'K-MGR-A' }));
    const out = await deliverRacing(keka, 'Employee Updated', 'K-RC6', async () => {
      await env.DB.prepare(
        `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at) VALUES ('h-rc6', ?1, ?2, '2025-01-01', NULL, 'hr', '2025-01-01T00:00:00Z')`,
      ).bind(deptA, p.id).run();
    });
    expect(out.status).toBe('failed');
    expect((await personBy('K-RC6'))!.department_id).toBe(deptA);
    await env.DB.prepare(`DELETE FROM org_unit_head WHERE id = 'h-rc6'`).run();
  });
});

describe('a department head', () => {
  it('is not moved by Keka while they head a department (needs_review, department_move_blocked)', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-HD1', kekaEmployee('K-HD1', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-HD1');
    const p = (await personBy('K-HD1'))!;
    await env.DB.prepare(
      `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at) VALUES ('h-hd1', ?1, ?2, '2025-01-01', NULL, 'hr', '2025-01-01T00:00:00Z')`,
    ).bind(deptA, p.id).run();
    keka.employees.set('K-HD1', kekaEmployee('K-HD1', { department: 'Sales', reportsTo: 'K-MGR-A' }));
    expect(await deliver(keka, 'Employee Updated', 'K-HD1')).toMatchObject({ status: 'needs_review' });
    expect(JSON.parse((await eventsFor('K-HD1')).at(-1)!.details_json).flags).toEqual(['department_move_blocked']);
    expect((await personBy('K-HD1'))!.department_id).toBe(deptA);
    await env.DB.prepare(`DELETE FROM org_unit_head WHERE id = 'h-hd1'`).run();
  });
});

describe('Keka\'s value beside an override stays current', () => {
  it('follows Keka for the manager, and clears when Keka agrees with the pin or says nothing', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-KV1', kekaEmployee('K-KV1', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-KV1');
    const p = (await personBy('K-KV1'))!;
    const ctx = await org.ctx(org.admin);
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: p.id }, body: { managerId: org.managerB.id } }); // pinned to Manager B
    const stored = async () => (await rows<{ keka_value: string | null }>(`SELECT keka_value FROM pilot_org_override WHERE person_id = ?1 AND field = 'manager'`, p.id))[0]?.keka_value;
    keka.employees.set('K-KV1', kekaEmployee('K-KV1', { department: 'Engineering', reportsTo: 'K-HEAD' }));
    expect((await deliver(keka, 'Employee Updated', 'K-KV1')).status).toBe('skipped_override');
    expect(await stored()).toBe('K-HEAD');
    keka.employees.set('K-KV1', kekaEmployee('K-KV1', { department: 'Engineering', reportsTo: 'K-MGR-B' })); // Keka comes round to the pin
    await deliver(keka, 'Employee Updated', 'K-KV1');
    expect(await stored()).toBeNull();
    keka.employees.set('K-KV1', kekaEmployee('K-KV1', { department: 'Engineering', reportsTo: 'K-HEAD' }));
    await deliver(keka, 'Employee Updated', 'K-KV1');
    expect(await stored()).toBe('K-HEAD');
    keka.employees.set('K-KV1', kekaEmployee('K-KV1', { department: 'Engineering' })); // Keka drops its manager
    await deliver(keka, 'Employee Updated', 'K-KV1');
    expect(await stored()).toBeNull();
    // a reset now applies nothing, instead of a manager Keka no longer has
    const reset = await call<{ appliedKeka: boolean }>(pilotOrgEndpoints, 'API-398', ctx, { params: { personId: p.id }, body: { field: 'manager', applyKeka: true } });
    expect(reset.appliedKeka).toBe(false);
    expect(await managerOf(p.id)).toBe(org.managerB.id);
  });

  it('does the same for the department', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-KV2', kekaEmployee('K-KV2', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-KV2');
    const p = (await personBy('K-KV2'))!;
    const ops = await addDepartment('Operations KV');
    await call(pilotOrgEndpoints, 'API-397', await org.ctx(org.admin), { params: { personId: p.id }, body: { departmentId: ops } });
    const stored = async () => (await rows<{ keka_value: string | null }>(`SELECT keka_value FROM pilot_org_override WHERE person_id = ?1 AND field = 'department'`, p.id))[0]?.keka_value;
    keka.employees.set('K-KV2', kekaEmployee('K-KV2', { department: 'Sales', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Updated', 'K-KV2');
    expect(await stored()).toBe('Sales');
    keka.employees.set('K-KV2', kekaEmployee('K-KV2', { department: 'Operations KV', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Updated', 'K-KV2');
    expect(await stored()).toBeNull();
  });
});

describe('the event log: raw names, and replay', () => {
  it('keeps Keka\'s own event name in the row, the summary and the details, and our kind for a mapped one', async () => {
    const keka = fakeKeka();
    await deliver(keka, 'Employee Birthday', 'K-LOG1');
    keka.employees.set('K-LOG2', kekaEmployee('K-LOG2', { department: 'Engineering' }));
    await deliver(keka, 'Employee Added', 'K-LOG2');
    const [ignored] = await rows<{ event_type: string; summary: string; details_json: string }>(`SELECT event_type, summary, details_json FROM pilot_keka_event WHERE hr_system_id = 'K-LOG1'`);
    expect(ignored).toMatchObject({ event_type: 'Employee Birthday', summary: 'Ignored: the event type "Employee Birthday" is not in the mapping.' });
    expect(JSON.parse(ignored!.details_json)).toEqual({ ignored: true, eventType: 'Employee Birthday' });
    const [added] = await rows<{ event_type: string; details_json: string }>(`SELECT event_type, details_json FROM pilot_keka_event WHERE hr_system_id = 'K-LOG2'`);
    expect(added!.event_type).toBe('Employee Added');
    expect(JSON.parse(added!.details_json)).toMatchObject({ kind: 'added' });
  });

  it('replays an exit that arrived while Keka refused us: the person is deactivated, and the new row names the old', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-RP1', kekaEmployee('K-RP1', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-RP1');
    keka.queue.push({ status: 403 });
    expect(await deliver(keka, 'Employee Exited', 'K-RP1')).toMatchObject({ status: 'failed' });
    const [failed] = await rows<{ id: string }>(`SELECT id FROM pilot_keka_event WHERE hr_system_id = 'K-RP1' AND status = 'failed'`);
    keka.employees.set('K-RP1', kekaEmployee('K-RP1', { relieved: true }));
    const admin = await org.ctx(org.admin);
    const out = await replayKekaEvent({ ...admin, env: KEKA_ENV }, failed!.id, { fetch: keka.fetch });
    expect(out.status).toBe('applied');
    expect((await personBy('K-RP1'))!.status).toBe('exited');
    const last = (await eventsFor('K-RP1')).at(-1)!;
    expect(JSON.parse(last.details_json)).toMatchObject({ replayOf: failed!.id, kind: 'exited' });
  });

  it('replays an unmapped event type as Keka\'s current state, and only for admins, only failed or needs_review rows, only when configured', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-RP2', kekaEmployee('K-RP2', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Joined The Company', 'K-RP2'); // not in the mapping: recorded, nothing applied
    expect(await personBy('K-RP2')).toBeUndefined();
    const [ign] = await rows<{ id: string }>(`SELECT id FROM pilot_keka_event WHERE hr_system_id = 'K-RP2'`);
    const admin = { ...(await org.ctx(org.admin)), env: KEKA_ENV };
    await expect(replayKekaEvent({ ...(await org.ctx(org.managerA)), env: KEKA_ENV }, ign!.id, { fetch: keka.fetch })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(replayKekaEvent({ ...admin, env: {} }, ign!.id, { fetch: keka.fetch })).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { refusal: 'keka_not_configured' } });
    await expect(replayKekaEvent(admin, '00000000-0000-4000-8000-000000000000', { fetch: keka.fetch })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await replayKekaEvent(admin, ign!.id, { fetch: keka.fetch })).status).toBe('applied');
    expect(await personBy('K-RP2')).toMatchObject({ status: 'active', department_id: deptA });
    const [done] = await rows<{ id: string }>(`SELECT id FROM pilot_keka_event WHERE hr_system_id = 'K-RP2' AND status = 'applied'`);
    await expect(replayKekaEvent(admin, done!.id, { fetch: keka.fetch })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });
});

describe('exits', () => {
  it('deactivates the person and moves their reports up', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-400', kekaEmployee('K-400', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    keka.employees.set('K-401', kekaEmployee('K-401', { department: 'Engineering', reportsTo: 'K-400' }));
    await deliver(keka, 'employee.added', 'K-400');
    await deliver(keka, 'employee.added', 'K-401');
    const [mid, leaf] = [(await personBy('K-400'))!, (await personBy('K-401'))!];
    expect(await managerOf(leaf.id)).toBe(mid.id);
    keka.employees.set('K-400', kekaEmployee('K-400', { relieved: true, reportsTo: 'K-MGR-A' }));
    const out = await deliver(keka, 'Employee Exited', 'K-400');
    expect(out.status).toBe('applied');
    expect((await personBy('K-400'))!.status).toBe('exited');
    expect(await managerOf(leaf.id)).toBe(org.managerA.id);
    // the same event again: already done
    expect((await deliver(keka, 'Employee Exited', 'K-400')).summary).toBe('Already deactivated.');
    const audits = await rows<{ actor_type: string }>(`SELECT actor_type FROM audit_event WHERE action = 'pilot.keka.ingest' AND subject_person_ref = (SELECT ref FROM person_ref WHERE person_id = ?1)`, mid.id);
    expect(audits.map((a) => a.actor_type)).toEqual(['system', 'system']); // the creation and the exit
  });

  it('holds the last admin\'s exit for a person', async () => {
    const keka = fakeKeka();
    await env.DB.prepare(`UPDATE person SET hr_system_id = 'K-ADMIN', version = version + 1 WHERE id = ?1`).bind(org.admin.id).run();
    keka.employees.set('K-ADMIN', kekaEmployee('K-ADMIN', { email: org.admin.email, relieved: true }));
    const out = await deliver(keka, 'employee.exited', 'K-ADMIN');
    expect(out.status).toBe('needs_review');
    expect((await personBy('K-ADMIN'))!.status).toBe('active');
  });

  it('does not deactivate when the event and Keka disagree, and flags a rehire', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-100', kekaEmployee('K-100', { department: 'Engineering' }));
    expect((await deliver(keka, 'employee.exited', 'K-100')).status).toBe('needs_review');
    expect((await personBy('K-100'))!.status).toBe('active');
    keka.employees.set('K-100', kekaEmployee('K-100', { relieved: true }));
    expect((await deliver(keka, 'employee.updated', 'K-100')).status).toBe('needs_review');
    expect((await personBy('K-100'))!.status).toBe('active');
    // exited here, working again in Keka
    keka.employees.set('K-400', kekaEmployee('K-400', { department: 'Engineering' }));
    const back = await deliver(keka, 'employee.updated', 'K-400');
    expect(back.status).toBe('needs_review');
    expect((await personBy('K-400'))!.status).toBe('exited');
  });

  it('still deactivates a relieved person who is here by work address alone', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-BYMAIL', kekaEmployee('K-BYMAIL', { department: 'Engineering' }));
    await deliver(keka, 'employee.added', 'K-BYMAIL');
    const { id } = (await personBy('K-BYMAIL'))!;
    await env.DB.prepare(`UPDATE person SET hr_system_id = NULL, version = version + 1 WHERE id = ?1`).bind(id).run();
    keka.employees.set('K-BYMAIL', kekaEmployee('K-BYMAIL', { relieved: true }));
    expect((await deliver(keka, 'employee.exited', 'K-BYMAIL')).status).toBe('applied');
    expect((await rows<{ status: string }>(`SELECT status FROM person WHERE id = ?1`, id))[0]!.status).toBe('exited');
  });

  it('records a relieved person who was never here as nothing to do', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-999', kekaEmployee('K-999', { relieved: true }));
    expect((await deliver(keka, 'employee.exited', 'K-999')).status).toBe('applied');
    expect(await personBy('K-999')).toBeUndefined();
  });
});

describe('failures', () => {
  it('says a 403 from Keka is a missing API key scope, and keeps the status in the event', async () => {
    const keka = fakeKeka();
    keka.queue.push({ status: 403 });
    expect(await deliver(keka, 'Employee Updated', 'K-403')).toMatchObject({ status: 'failed', summary: 'Keka refused access: the API key lacks the Employee And Org Information scope.' });
    const [ev] = await eventsFor('K-403');
    expect(JSON.parse(ev!.details_json)).toMatchObject({ code: 'keka_forbidden', status: 403 });
  });

  it('records a Keka failure as failed with a generic summary, and the retry applies it', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-500', kekaEmployee('K-500', { department: 'Sales', reportsTo: 'K-MGR-B' }));
    keka.queue.push({ status: 500 });
    const first = await deliver(keka, 'employee.added', 'K-500');
    expect(first.status).toBe('failed');
    expect(await personBy('K-500')).toBeUndefined();
    const second = await deliver(keka, 'employee.added', 'K-500');
    expect(second.status).toBe('applied');
    const evs = await eventsFor('K-500');
    expect(evs.map((e) => e.status)).toEqual(['failed', 'applied']);
    expect(new Set(evs.map((e) => e.event_id)).size).toBe(2); // never "a duplicate"
    expect(evs[0]!.summary).not.toMatch(/500|Error|boom/);
  });

  it('records a failed write in a second write, then the retry succeeds', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-510', kekaEmployee('K-510', { department: 'Sales', reportsTo: 'K-MGR-B' }));
    const base = await systemCtx();
    let tripped = false;
    const db = new Proxy(base.db, {
      get(target, key) {
        if (key === 'batch') {
          return async (stmts: D1PreparedStatement[]) => {
            if (!tripped && stmts.length > 3) {
              tripped = true;
              throw new Error('boom: disk on fire');
            }
            return target.batch(stmts);
          };
        }
        const v = Reflect.get(target, key) as unknown;
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    const out = await ingestKekaEvent({ ...base, db }, createKekaClient(config(), { fetch: keka.fetch }), { employeeId: 'K-510', eventType: 'employee.added' });
    expect(tripped).toBe(true);
    expect(out.status).toBe('failed');
    expect(out.summary).not.toContain('boom');
    expect(await personBy('K-510')).toBeUndefined();
    expect((await eventsFor('K-510')).map((e) => e.status)).toEqual(['failed']);
    expect((await deliver(keka, 'employee.added', 'K-510')).status).toBe('applied');
    expect((await eventsFor('K-510')).map((e) => e.status)).toEqual(['failed', 'applied']);
  });

  it('lists the events for an admin (API-400) and refuses anyone else', async () => {
    const list = await call<{ items: PilotKekaEventItem[] }>(pilotOrgEndpoints, 'API-400', await org.ctx(org.admin), { query: { limit: '200' } });
    expect(list.items.length).toBeGreaterThan(10);
    expect(new Set(list.items.map((i) => i.status))).toEqual(new Set(['applied', 'skipped_override', 'needs_review', 'failed']));
    await expect(call(pilotOrgEndpoints, 'API-400', await org.ctx(org.managerA), { query: {} })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('the dry-run sync report (API-403)', () => {
  it('reports what an apply would do, over every page, and changes nothing', async () => {
    const keka = fakeKeka();
    keka.departments = [
      { id: 'kd-Engineering', name: 'Engineering', parentId: null, isArchived: false },
      { id: 'kd-Marketing', name: 'Marketing', parentId: null, isArchived: false },
      { id: 'kd-Old', name: 'Old Dept', parentId: null, isArchived: true },
    ];
    keka.list = [
      kekaEmployee('K-MGR-A', { email: org.managerA.email, department: 'Engineering' }), // unchanged
      kekaEmployee('K-600', { department: 'Engineering', reportsTo: 'K-MGR-A' }), // create
      kekaEmployee('K-601', { department: 'Marketing', reportsTo: 'K-MGR-A' }), // not a pilot department: not listed
      kekaEmployee('K-602', { department: 'Engineering', reportsTo: 'K-GHOST' }), // manager unknown -> review
      kekaEmployee('K-100', { department: 'Engineering', reportsTo: 'K-MGR-A' }), // pod/override held -> review
      ...Array.from({ length: 205 }, (_, i) => kekaEmployee(`K-7${String(i).padStart(3, '0')}`, { department: 'Engineering' })),
    ];
    const before = (await rows(`SELECT 1 FROM person`)).length;
    const events = (await rows(`SELECT 1 FROM pilot_keka_event`)).length;
    const report = PilotKekaSyncReport.parse(await previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch }));
    expect(report).toMatchObject({ dryRun: true, truncated: false });
    expect(report.departments).toEqual({ inKeka: 2, matched: 1, missing: ['Marketing'] });
    expect(report.people.inKeka).toBe(209);
    const reported = report.items.filter((i) => i.flags.includes('not_working_in_keka') || i.flags.includes('left_pilot_scope'));
    expect(report.people).toMatchObject({ create: 206, unchanged: 1, review: 2 + reported.length });
    expect(report.items.find((i) => i.hrSystemId === 'K-601')).toBeUndefined();
    expect(report.items.find((i) => i.hrSystemId === 'K-602')).toMatchObject({ action: 'review', flags: ['manager_unmatched'] });
    expect(keka.calls.filter((c) => c.includes('/hris/employees?')).length).toBe(2); // 210 people: two pages of 200
    expect((await rows(`SELECT 1 FROM person`)).length).toBe(before);
    expect((await rows(`SELECT 1 FROM pilot_keka_event`)).length).toBe(events);
  });

  it('names who is still here and linked to Keka but not on its Working list (an exit nothing else would bring in)', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-GONE', kekaEmployee('K-GONE', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-GONE');
    keka.list = [kekaEmployee('K-MGR-A', { email: org.managerA.email, department: 'Engineering' })];
    const report = await previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch });
    expect(report.items.find((i) => i.hrSystemId === 'K-GONE')).toMatchObject({ action: 'review', changes: [], flags: ['not_working_in_keka'] });
    expect(report.items.find((i) => i.hrSystemId === 'K-MGR-A')).toBeUndefined(); // listed and unchanged
    // a list read only in part says nothing about who is missing
    keka.list = Array.from({ length: 4001 }, (_, i) => kekaEmployee(`K-9${String(i).padStart(4, '0')}`));
    keka.departments = [{ id: 'kd-Engineering', name: 'Engineering' }];
    const partial = await previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch });
    expect(partial.truncated).toBe(true);
    expect(partial.items.some((i) => i.flags.includes('not_working_in_keka'))).toBe(false);
  });

  it('judges a manager as the apply does: one who left or is suspended here is unmatched, and a loop is a cycle', async () => {
    const keka = fakeKeka();
    keka.employees.set('K-PV1', kekaEmployee('K-PV1', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    keka.employees.set('K-PV2', kekaEmployee('K-PV2', { department: 'Engineering', reportsTo: 'K-MGR-A' }));
    await deliver(keka, 'Employee Added', 'K-PV1');
    await deliver(keka, 'Employee Added', 'K-PV2');
    const pv2 = (await personBy('K-PV2'))!;
    await env.DB.prepare(`UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1`).bind(pv2.id).run();
    keka.list = [
      kekaEmployee('K-PV1', { department: 'Engineering', reportsTo: 'K-PV2' }), // manager suspended here
      kekaEmployee('K-MGR-A', { email: org.managerA.email, department: 'Engineering', reportsTo: 'K-PV1' }), // K-PV1 is below them: a loop
    ];
    const report = await previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch });
    await env.DB.prepare(`UPDATE person SET suspended = 0, version = version + 1 WHERE id = ?1`).bind(pv2.id).run();
    expect(report.items.find((i) => i.hrSystemId === 'K-PV1')).toMatchObject({ action: 'review', changes: [], flags: ['manager_unmatched'] });
    expect(report.items.find((i) => i.hrSystemId === 'K-MGR-A')).toMatchObject({ action: 'review', changes: [], flags: ['manager_cycle'] });
  });

  it('is for admins, needs Keka\'s credentials, and answers 502 when Keka does', async () => {
    await expect(previewKekaSync({ ...(await org.ctx(org.managerA)), env: KEKA_ENV })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const noCreds = { ...(await org.ctx(org.admin)), env: {} };
    await expect(previewKekaSync(noCreds)).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    const keka = fakeKeka();
    keka.queue.push({ status: 500 });
    await expect(previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch })).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });

  it('answers a 403 from Keka with a 409 the screen can read, not a retry-later 502', async () => {
    const keka = fakeKeka();
    keka.queue.push({ status: 403 });
    await expect(previewKekaSync(asSystem(await org.ctx(org.admin)), { fetch: keka.fetch })).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
      status: 409,
      details: { refusal: 'keka_forbidden', keka: { status: 403 } },
    });
  });
});
