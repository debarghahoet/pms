// WI-LL-55 against the real schema (08 §A4.1a): persona sign-in is §8.2's batch without the identity link, marked
// via = 'persona' and audited as auth.persona_sign_in; its step-up rotates the session; API-004 sends a persona
// session to SCR-01's form. Every person and secret here is synthetic and made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Persona, personaDirectory, sessionIdHash } from '@pms/access';
import { ApiErrorBody, PersonaRefusal, Session } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addMs, istDate, nowUtc } from '@pms/platform/time';
import { createApp } from './app';
import type { AppDeps } from './http';
import { addLine, addLink, addPerson, addRole, addSession, cookieOf, prepareDb, randomSecret, spa, testEnv, type TestEnv } from './test-fixtures';

const db = env.DB;
beforeAll(() => prepareDb(db));

interface World {
  readonly e: TestEnv;
  readonly code: string;
  readonly deps: AppDeps;
  readonly people: Record<string, { id: string; ref: string }>;
}

/** A staging build with a fresh code and a directory of personas made for this test. */
async function world(specs: Record<string, Parameters<typeof addPerson>[1] & { role?: string; seeded?: boolean }>): Promise<World> {
  const code = randomSecret();
  const e = testEnv(db, { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code });
  const people: World['people'] = {};
  const list: Persona[] = [];
  for (const [key, spec] of Object.entries(specs)) {
    // A fresh employee number per test: the persona names its person by it, never by id (§A4.1a).
    const employeeNumber = `SYN-TEST-${uuid()}`;
    const p = spec.seeded === false ? { id: uuid(), ref: '' } : await addPerson(db, { ...spec, employeeNumber });
    if (spec.role !== undefined) await addRole(db, p.id, spec.role);
    people[key] = p;
    list.push({ key, label: `Persona ${key}`, team: 'tech', roles: [], employeeNumber });
  }
  return { e, code, deps: { personas: personaDirectory(list) }, people };
}

function signIn(w: World, key: string, opts: { mode?: 'login' | 'step_up'; sid?: string; code?: string } = {}) {
  const init = {
    method: 'POST',
    headers: { ...spa(opts.sid), 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, accessCode: opts.code ?? w.code, mode: opts.mode ?? 'login', returnTo: '/team' }),
  };
  return createApp(w.e, w.deps).request('https://pms.test/auth/persona', init, w.e);
}

async function audits(personRef: string) {
  const r = await db
    .prepare('SELECT action, decision, reason_code, details_json, actor_person_ref, session_id_hash FROM audit_event WHERE subject_person_ref = ?1 ORDER BY seq')
    .bind(personRef)
    .all<Record<string, unknown>>();
  return r.results;
}

async function sessionOf(w: World, sid: string) {
  const h = await sessionIdHash(sid, w.e.SESSION_PEPPER ?? '');
  return db.prepare('SELECT * FROM session WHERE id_hash = ?1').bind(h).first<Record<string, unknown>>();
}

describe('API-164 login', () => {
  it('signs a persona in: 204, the cookie, a persona session and auth.persona_sign_in', async () => {
    const w = await world({ tech_engineer: {} });
    const res = await signIn(w, 'tech_engineer');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/^__Host-pms_sid=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax(,|$)/);
    // the page-shape hint: readable by the page (no HttpOnly), the capabilities and nothing that names the person
    const hint = (res.headers.get('set-cookie') ?? '').match(/__Host-pms_ui=([^;]*); Path=\/; Secure; SameSite=Lax/);
    expect(hint).not.toBeNull();
    expect(JSON.parse(decodeURIComponent(hint?.[1] ?? ''))).toEqual({ c: expect.any(Array), v: false });
    const sid = cookieOf(res) ?? '';
    const row = await sessionOf(w, sid);
    expect(row).toMatchObject({ via: 'persona', idle_limit_s: 1800, privileged: 0, step_up_at: null, ip_prefix: '192.0.2.0/24' });
    expect(Date.parse(String(row?.absolute_expires_at)) - Date.parse(String(row?.created_at))).toBe(8 * 3600_000);
    const [event] = await audits(w.people.tech_engineer?.ref ?? '');
    expect(event).toMatchObject({ action: 'auth.persona_sign_in', decision: 'allow', actor_person_ref: w.people.tech_engineer?.ref });
    expect(JSON.parse(String(event?.details_json))).toEqual({ persona: 'tech_engineer', mode: 'login' });
    const session = Session.parse(await (await createApp(w.e, w.deps).request('https://pms.test/api/v1/session', { headers: spa(sid) }, w.e)).json());
    expect(session).toMatchObject({ via: 'persona', person: { id: w.people.tech_engineer?.id } });
  });

  it("leaves the person's identity link as it was, so they can still bind at Google (§A4.1a step 4)", async () => {
    const w = await world({ tech_engineer: {} });
    const id = w.people.tech_engineer?.id ?? '';
    await addLink(db, id);
    const link = () => db.prepare('SELECT * FROM identity_link WHERE person_id = ?1').bind(id).first();
    const before = await link();
    expect((await signIn(w, 'tech_engineer')).status).toBe(204);
    expect(await link()).toEqual(before);
  });

  it('gives an HR admin persona a privileged session: 15 minutes idle (AZ-14)', async () => {
    const w = await world({ hr_admin_1: { role: 'hr_admin' } });
    const res = await signIn(w, 'hr_admin_1');
    expect(res.status).toBe(204);
    expect(await sessionOf(w, cookieOf(res) ?? '')).toMatchObject({ idle_limit_s: 900, privileged: 1 });
  });

  it.each([
    ['suspended', { suspended: true }, 'suspended'],
    ['before the joining date', { joinedOn: '2999-01-01' }, 'pre_joining'],
    ['marked pre-joining', { status: 'pre_joining' as const, joinedOn: '2999-01-01' }, 'pre_joining'],
    ['exited', { status: 'exited' as const }, 'no_access'],
    ['without an access basis', { basis: false }, 'no_access'],
    ['with no joining date', { joinedOn: null }, 'no_access'],
  ])('refuses a persona %s with 403 and the outcome, audited as a denial', async (_label, spec, outcome) => {
    const w = await world({ edge: spec });
    const res = await signIn(w, 'edge');
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
    const body = ApiErrorBody.parse(await res.json());
    expect(body.error.code).toBe('FORBIDDEN');
    expect(PersonaRefusal.parse(body.error.details)).toEqual({ outcome });
    const events = await audits(w.people.edge?.ref ?? '');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'auth.persona_sign_in', decision: 'deny', reason_code: outcome, session_id_hash: null });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM session WHERE person_id = ?1').bind(w.people.edge?.id).first('n')).toBe(0);
  });

  // AZ-11 (e)'s line basis: a primary line in force today over someone on a roster. Lines are [valid_from, valid_to)
  // (08 §6.3), so one ending today no longer counts; a dotted line never does (AZ-77).
  it.each([
    ['a primary line ending tomorrow', { validTo: 1 }, 204],
    ['a primary line ending today', { validTo: 0 }, 403],
    ['a primary line starting tomorrow', { validFrom: 1 }, 403],
    ['a dotted line', { kind: 'dotted' as const }, 403],
  ])('lets a manager in on a line basis only while it is in force: %s', async (_label, line, status) => {
    const w = await world({ manager: { basis: false }, report: {} });
    const day = (n: number) => istDate(addMs(nowUtc(), n * 86_400_000));
    await addLine(db, w.people.report?.id ?? '', w.people.manager?.id ?? '', {
      ...('kind' in line ? { kind: line.kind } : {}),
      ...('validTo' in line ? { validTo: day(line.validTo) } : {}),
      ...('validFrom' in line ? { validFrom: day(line.validFrom) } : {}),
    });
    const res = await signIn(w, 'manager');
    expect(res.status).toBe(status);
    if (status === 403) expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ outcome: 'no_access' });
  });

  it("refuses a key whose person isn't seeded as no_access, not a failure", async () => {
    const w = await world({ ghost: { seeded: false } });
    const res = await signIn(w, 'ghost');
    expect(res.status).toBe(403);
    expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ outcome: 'no_access' });
  });

  it('answers MAINTENANCE while the mode is locked, except for a System admin (AZ-21)', async () => {
    const w = await world({ member: {}, sysadmin: { role: 'system_admin' } });
    const t = nowUtc();
    await db
      .prepare("INSERT OR REPLACE INTO access_mode (id, mode, created_at, updated_at) VALUES (1, 'locked', ?1, ?1)")
      .bind(t)
      .run();
    try {
      const res = await signIn(w, 'member');
      expect(res.status).toBe(503);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('MAINTENANCE');
      expect((await signIn(w, 'sysadmin')).status).toBe(204);
    } finally {
      await db.prepare('DELETE FROM access_mode WHERE id = 1').run();
    }
  });

  it('answers 401 for a wrong code: no session, no audit row', async () => {
    const w = await world({ tech_engineer: {} });
    const res = await signIn(w, 'tech_engineer', { code: randomSecret() });
    expect(res.status).toBe(401);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
    expect(await audits(w.people.tech_engineer?.ref ?? '')).toEqual([]);
  });

  it('refuses a key not on the list once the code matches', async () => {
    const w = await world({ tech_engineer: {} });
    const res = await signIn(w, 'not_a_persona');
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ fields: ['key'] });
  });

  it('keeps at most 5 sessions: the sixth evicts the oldest (AZ-14)', async () => {
    const w = await world({ tech_engineer: {} });
    const id = w.people.tech_engineer?.id ?? '';
    const oldest = await addSession(db, w.e.SESSION_PEPPER ?? '', id, { createdAt: addMs(nowUtc(), -50 * 60_000) });
    for (let i = 4; i >= 1; i--) await addSession(db, w.e.SESSION_PEPPER ?? '', id, { createdAt: addMs(nowUtc(), -i * 60_000) });
    const res = await signIn(w, 'tech_engineer');
    expect(res.status).toBe(204);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM session WHERE person_id = ?1').bind(id).first('n')).toBe(5);
    expect(await sessionOf(w, oldest)).toBeNull();
    expect(await sessionOf(w, cookieOf(res) ?? '')).not.toBeNull();
  });
});

describe('API-164 step_up and API-004 for persona sessions', () => {
  it('rotates the session with step_up_at = now, keeping its start and its 8-hour end (AZ-15)', async () => {
    const w = await world({ hr_admin_1: { role: 'hr_admin' } });
    const id = w.people.hr_admin_1?.id ?? '';
    const created = addMs(nowUtc(), -60 * 60_000);
    const absolute = addMs(created, 8 * 3600_000);
    const old = await addSession(db, w.e.SESSION_PEPPER ?? '', id, { via: 'persona', createdAt: created, absoluteExpiresAt: absolute, privileged: true });
    const res = await signIn(w, 'hr_admin_1', { mode: 'step_up', sid: old });
    expect(res.status).toBe(204);
    const sid = cookieOf(res) ?? '';
    expect(sid).not.toBe(old);
    expect(await sessionOf(w, old)).toBeNull();
    const row = await sessionOf(w, sid);
    expect(row).toMatchObject({ via: 'persona', created_at: created, absolute_expires_at: absolute, idle_limit_s: 900, privileged: 1 });
    expect(Date.now() - Date.parse(String(row?.step_up_at))).toBeLessThan(60_000);
    const events = await audits(w.people.hr_admin_1?.ref ?? '');
    expect(JSON.parse(String(events.at(-1)?.details_json))).toEqual({ persona: 'hr_admin_1', mode: 'step_up' });
    const session = Session.parse(await (await createApp(w.e, w.deps).request('https://pms.test/api/v1/session', { headers: spa(sid) }, w.e)).json());
    expect(session.stepUpUntil).toBe(addMs(String(row?.step_up_at) as typeof created, 10 * 60_000));
  });

  it.each([
    ['as another persona', 'other', 'persona', 403],
    ['from a Google session', 'self', 'google', 403],
  ] as const)('refuses a step-up %s', async (_label, as, via, status) => {
    const w = await world({ self: {}, other: {} });
    const sid = await addSession(db, w.e.SESSION_PEPPER ?? '', w.people.self?.id ?? '', { via });
    const res = await signIn(w, as, { mode: 'step_up', sid });
    expect(res.status).toBe(status);
    expect(await sessionOf(w, sid)).not.toBeNull();
  });

  // Once the code has matched, a 401 can't mean a wrong code: SCR-01's form tells the two apart by the error code.
  it.each([
    ['without a session cookie', false],
    ['with a cookie for a session the server does not hold', true],
  ] as const)('answers SESSION_ENDED to a step-up %s, and clears the cookie', async (_label, withCookie) => {
    const w = await world({ self: {} });
    const res = await signIn(w, 'self', { mode: 'step_up', ...(withCookie ? { sid: 'A'.repeat(43) } : {}) });
    expect(res.status).toBe(401);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('SESSION_ENDED');
    expect(res.headers.get('set-cookie')).toMatch(/^__Host-pms_sid=;/);
    expect(await audits(w.people.self?.ref ?? '')).toEqual([]);
  });

  it('still answers UNAUTHENTICATED to a step-up with a wrong code, with or without a session', async () => {
    const w = await world({ self: {} });
    const sid = await addSession(db, w.e.SESSION_PEPPER ?? '', w.people.self?.id ?? '', { via: 'persona' });
    for (const opts of [{}, { sid }]) {
      const res = await signIn(w, 'self', { mode: 'step_up', code: randomSecret(), ...opts });
      expect(res.status).toBe(401);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
    }
    expect(await sessionOf(w, sid)).not.toBeNull();
  });

  it("sends a persona session's API-004 to SCR-01's persona step-up form", async () => {
    const w = await world({ hr_admin_1: { role: 'hr_admin' } });
    const sid = await addSession(db, w.e.SESSION_PEPPER ?? '', w.people.hr_admin_1?.id ?? '', { via: 'persona', privileged: true });
    const res = await createApp(w.e, w.deps).request('https://pms.test/auth/step-up?return=%2Fadmin%2Fpeople', { headers: spa(sid) }, w.e);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/sign-in/step-up?persona=hr_admin_1&return=%2Fadmin%2Fpeople');
    expect(w.e.RL_SENSITIVE.keys).toHaveLength(1);
  });

  it('refuses a persona session at API-004 in a build without persona sign-in', async () => {
    const w = await world({ hr_admin_1: { role: 'hr_admin' } });
    const prod = { ...w.e, ENVIRONMENT: 'production' };
    const sid = await addSession(db, w.e.SESSION_PEPPER ?? '', w.people.hr_admin_1?.id ?? '', { via: 'persona', privileged: true });
    const res = await createApp(prod, w.deps).request('https://pms.test/auth/step-up', { headers: spa(sid) }, prod);
    expect(res.status).toBe(403);
  });

  it('refuses an off-site return path at API-004', async () => {
    const w = await world({ self: {} });
    const sid = await addSession(db, w.e.SESSION_PEPPER ?? '', w.people.self?.id ?? '', { via: 'persona' });
    const res = await createApp(w.e, w.deps).request('https://pms.test/auth/step-up?return=%2F%2Fexample.test', { headers: spa(sid) }, w.e);
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(await res.json()).error.details).toEqual({ fields: ['return'] });
  });
});
