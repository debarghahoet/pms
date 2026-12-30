// A Keka-backed staging (BUILD-KEKA-IMPORT, lane T): the admins-only seed, then people made as the Keka import makes them, personas signing
// in as them by work email (PERSONA_EMAILS), and the demo KPIs applied on top. Every person here is synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { isPersonaCode, provisionPerson } from '@pms/access';
import { ApiErrorBody, PersonaList, PilotKpiView, Session } from '@pms/contracts/api';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { nowUtc } from '@pms/platform/time';
import { dataKeyMarker, writeAdmins } from '../../../db/seed/admins.ts';
import { IMPORTED_PEOPLE_SQL, pilotDemoStatements } from '../../../db/seed/pilot-demo-sql.ts';
import { currentKek, seedSealer } from '../../../db/seed/seal.ts';
import { seedSql, SYNTHETIC_ONLY_GUARD } from '../../../db/seed/sql.ts';
import { applyStatements, TEST_KEK } from '../../../db/seed/testkit.ts';
import { MAPPED_PERSONAS, PERSONAS } from '../../../db/seed/personas.ts';
import { applyMigrations } from '../../../db/test-migrations.ts';
import { pickPersonas } from '../../../tools/pilot-staging-pick.ts';
import { createApp } from './app';
import { cookieOf, randomSecret, spa, testEnv } from './test-fixtures';

const db = env.DB;
const AS_OF = '2026-12-23';
const code = randomSecret();
const EMAILS = { tech_head: 'head@example.test', tech_manager: 'manager@example.test', tech_engineer: 'member@example.test', marketing_manager: 'Marketer@Example.Test' };
const staging = testEnv(db, { ...TEST_KEK, PRODUCT: 'pilot', ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code, PERSONA_EMAILS: JSON.stringify(EMAILS) });
const unmapped = testEnv(db, { PRODUCT: 'pilot', ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code, SESSION_PEPPER: staging.SESSION_PEPPER ?? '' });

const made: Record<string, string> = {};

const kek = () => {
  const k = currentKek(TEST_KEK);
  if (!k) throw new Error('no test KEK');
  return k;
};

async function adminSeed(): Promise<void> {
  const sealer = await seedSealer(kek(), [dataKeyMarker(AS_OF)], 4, `${AS_OF}T03:30:00.000Z`);
  await applyStatements(db, await seedSql(writeAdmins(), 'plain'));
  await applyStatements(db, [SYNTHETIC_ONLY_GUARD, ...sealer.header]);
}

beforeAll(async () => {
  await applyMigrations(db);
  await adminSeed();
});

const count = async (sql: string, ...binds: unknown[]): Promise<number> => (await db.prepare(sql).bind(...binds).first<{ n: number }>())?.n ?? -1;
const personId = async (email: string): Promise<string> => (await db.prepare('SELECT id FROM person WHERE work_email = ?1').bind(email).first<{ id: string }>())?.id ?? '';

function signIn(e: typeof staging, key: string, opts: { mode?: 'login' | 'step_up'; sid?: string } = {}) {
  const init = { method: 'POST', headers: { ...spa(opts.sid), 'Content-Type': 'application/json' }, body: JSON.stringify({ key, accessCode: code, mode: opts.mode ?? 'login' }) };
  return createApp(e).request('https://pms.test/auth/persona', init, e);
}
const listed = async (e: typeof staging) => PersonaList.parse(await (await createApp(e).request('https://pms.test/auth/personas', { headers: spa() }, e)).json()).items;
const sessionPerson = async (e: typeof staging, sid: string) => Session.parse(await (await createApp(e).request('https://pms.test/api/v1/session', { headers: spa(sid) }, e)).json()).person.id;

describe('the admins-only seed', () => {
  it('holds exactly the five admin people, with their roles, two departments and no pilot rows', async () => {
    const people = await db.prepare('SELECT employee_number AS n, hr_system_id AS h FROM person ORDER BY employee_number').all<{ n: string; h: string | null }>();
    expect(people.results.map((p) => p.n)).toEqual(['SYN-H001', 'SYN-H002', 'SYN-H003', 'SYN-H004', 'SYN-L001']);
    expect(people.results.every((p) => p.h === null)).toBe(true);
    const roles = await db.prepare('SELECT role FROM role_grant ORDER BY role').all<{ role: string }>();
    expect(roles.results.map((r) => r.role)).toEqual(['hr_admin', 'hr_admin', 'hr_sponsor', 'hrbp', 'leadership_viewer']);
    expect((await db.prepare(`SELECT name, hr_system_id FROM org_unit WHERE kind = 'department' ORDER BY name`).all()).results).toEqual([
      { name: 'Leadership', hr_system_id: null },
      { name: 'People Operations', hr_system_id: null },
    ]);
    for (const t of ['pilot_kpi', 'pilot_self_feedback', 'pilot_position', 'ws_objective']) expect(await count(`SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });

  it('can be applied again without writing anything', async () => {
    await adminSeed();
    expect(await count('SELECT count(*) AS n FROM person')).toBe(5);
  });

  it('lets the pilot admin sign in as a persona, privileged', async () => {
    const res = await signIn(unmapped, 'hr_admin_a');
    expect(res.status).toBe(204);
    const session = Session.parse(await (await createApp(unmapped).request('https://pms.test/api/v1/session', { headers: spa(cookieOf(res)) }, unmapped)).json());
    expect(session.roles.map((r) => r.role)).toEqual(['hr_admin']);
    expect(session.idleLimitSeconds).toBe(900);
  });
});

describe('personas mapped to imported people', () => {
  beforeAll(async () => {
    const admin = await personId('people.hr.admin.a@synthetic.example');
    const add = async (key: string, email: string, departmentId: string, managerPersonId: string | null) => {
      const r = await provisionPerson(
        db,
        { workEmail: email, displayName: `Synthetic ${key}`, departmentId, managerPersonId, joinedOn: '2025-01-06' },
        { now: nowUtc(), budget: new Budget(REQUEST_LIMITS), actor: { personId: admin, personRef: null }, request: { requestId: `test-${key}`, ipPrefix: '192.0.2.0/24', uaHash: '0'.repeat(64) } },
      );
      if (!r.ok) throw new Error(`not provisioned: ${r.refusal}`);
      made[key] = r.personId;
    };
    const dept = async (name: string) => {
      const id = crypto.randomUUID();
      await db.prepare(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) SELECT ?1, 'department', ?2, id, 'app', ?3, ?3 FROM org_unit WHERE kind = 'company'`).bind(id, name, nowUtc()).run();
      return id;
    };
    const tech = await dept('Tech & Engineering');
    await add('tech_head', EMAILS.tech_head, tech, null);
    await add('tech_manager', EMAILS.tech_manager, tech, made.tech_head ?? null);
    await add('tech_engineer', EMAILS.tech_engineer, tech, made.tech_manager ?? null);
    await add('marketing_manager', EMAILS.marketing_manager.toLowerCase(), await dept('Ads & Marketing'), null);
  });

  it('signs each mapped key in as the person with that work email', async () => {
    for (const key of Object.keys(EMAILS)) {
      const res = await signIn(staging, key);
      expect(res.status, key).toBe(204);
      expect(await sessionPerson(staging, cookieOf(res) ?? ''), key).toBe(made[key]);
    }
  });

  it('lists a mapped slot under its own label with no roles, and a mapped-only persona only when mapped', async () => {
    const mine = await listed(staging);
    expect(mine.find((p) => p.key === 'tech_head')).toEqual({ key: 'tech_head', label: 'Tech head', team: 'tech', roles: [] });
    expect(mine.find((p) => p.key === 'marketing_manager')?.label).toBe('Marketing manager');
    expect(mine.map((p) => p.key)).not.toContain('marketing_member');
    expect(JSON.stringify(mine).toLowerCase()).not.toContain('example');
    const plain = await listed(unmapped);
    expect(plain.map((p) => p.key)).not.toContain('marketing_manager');
    expect(plain.find((p) => p.key === 'tech_head')?.label).toBe('Tech Head, department head and Tech lead');
  });

  it('lists only the mapped slots and the admins-only seed\'s personas once real people are mapped, and each of them signs in', async () => {
    const keys = (await listed(staging)).map((p) => p.key);
    expect([...keys].sort()).toEqual([...Object.keys(EMAILS), 'hr_admin_a', 'hr_admin_b', 'hr_sponsor', 'hrbp', 'leadership_viewer'].sort());
    for (const key of keys) expect((await signIn(staging, key)).status, key).toBe(204);
    expect(PERSONAS.filter((p) => p.keptWithRealPeople === true).map((p) => p.employeeNumber).sort()).toEqual(['SYN-H001', 'SYN-H002', 'SYN-H003', 'SYN-H004', 'SYN-L001']);
  });

  it('keeps every persona\'s company code out of what a write may give', () => {
    expect([...PERSONAS, ...MAPPED_PERSONAS].filter((p) => !isPersonaCode(p.employeeNumber)).map((p) => p.key)).toEqual([]);
  });

  it('treats an unmapped mapped-only key as unknown, and an unmapped seed key as today (nobody here: no access)', async () => {
    expect((await signIn(staging, 'marketing_member')).status).toBe(400);
    expect((await signIn(unmapped, 'marketing_manager')).status).toBe(400);
    const res = await signIn(unmapped, 'tech_head');
    expect(res.status).toBe(403);
    expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ outcome: 'no_access' });
  });

  it.each([
    ['is suspended', 'UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1', 'UPDATE person SET suspended = 0, version = version + 1 WHERE id = ?1'],
    ['has left', `UPDATE person SET status = 'exited', exited_on = '2026-01-02', version = version + 1 WHERE id = ?1`, `UPDATE person SET status = 'active', exited_on = NULL, version = version + 1 WHERE id = ?1`],
  ])('refuses a mapped person who %s', async (_label, change, undo) => {
    await db.prepare(change).bind(made.tech_engineer).run();
    try {
      expect((await signIn(staging, 'tech_engineer')).status).toBe(403);
    } finally {
      await db.prepare(undo).bind(made.tech_engineer).run();
    }
  });

  it('steps up only the session of the same person, and API-004 finds their persona', async () => {
    const sid = cookieOf(await signIn(staging, 'tech_manager')) ?? '';
    const app = createApp(staging);
    const res = await app.request('https://pms.test/auth/step-up?return=%2Fteam', { headers: spa(sid) }, staging);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/sign-in/step-up?persona=tech_manager&return=%2Fteam');
    expect((await signIn(staging, 'tech_head', { mode: 'step_up', sid })).status).toBe(403);
    const up = await signIn(staging, 'tech_manager', { mode: 'step_up', sid });
    expect(up.status).toBe(204);
    expect(await sessionPerson(staging, cookieOf(up) ?? '')).toBe(made.tech_manager);
  });

  it('ignores a PERSONA_EMAILS that is not the expected JSON', async () => {
    const broken = { ...unmapped, PERSONA_EMAILS: '{"tech_head":' };
    expect((await listed(broken)).map((p) => p.key)).not.toContain('marketing_manager');
    expect((await signIn(broken, 'hr_admin_a')).status).toBe(204);
  });

  it('has no persona routes in production, mapped or not', async () => {
    const production = { ...staging, ENVIRONMENT: 'production' };
    expect((await signIn(production, 'tech_head')).status).toBe(404);
    expect((await createApp(production).request('https://pms.test/auth/personas', { headers: spa() }, production)).status).toBe(404);
  });

  it('takes the demo KPIs on top, sealed with a key the Worker opens', async () => {
    const people = await db.prepare(IMPORTED_PEOPLE_SQL).all<{ id: string; email: string; departmentId: string; departmentName: string; managerId: string | null; isHead: number }>();
    expect(people.results.map((p) => p.id).sort()).toEqual(Object.values(made).sort());
    const picks = pickPersonas(people.results.map((p) => ({ ...p, isHead: p.isHead === 1 })));
    expect(picks.find((p) => p.slot === 'tech_head')?.person?.id).toBe(made.tech_head);
    const { statements, counts } = await pilotDemoStatements(people.results, AS_OF, kek());
    await applyStatements(db, statements);
    await applyStatements(db, statements);
    expect(await count('SELECT count(*) AS n FROM pilot_kpi')).toBe(counts.kpis);
    expect(await count('SELECT count(*) AS n FROM pilot_kpi_month')).toBe(counts.checkins);
    for (const t of ['pilot_kpi_rating', 'pilot_self_feedback', 'pilot_notification']) expect(await count(`SELECT count(*) AS n FROM ${t}`), t).toBe(0);
    const sid = cookieOf(await signIn(staging, 'tech_engineer')) ?? '';
    const res = await createApp(staging).request('https://pms.test/api/v1/pilot/kpis/mine', { headers: spa(sid) }, staging);
    expect(res.status).toBe(200);
    const mine = PilotKpiView.parse(await res.json());
    const written = await count('SELECT count(*) AS n FROM pilot_kpi WHERE person_id = ?1', made.tech_engineer);
    expect(written).toBeGreaterThanOrEqual(2);
    const kpis = [...mine.assigned, ...mine.own];
    expect(kpis).toHaveLength(written);
    expect(kpis.every((k) => k.description.length > 10)).toBe(true);
  });
});
