// WI-LL-08's session core over HTTP (08 §8.3, §8.5; AZ-11, AZ-13 to AZ-15): API-005 and API-003 against the real
// schema. Every person, session and secret here is synthetic and made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, Session } from '@pms/contracts/api';
import { addMs, type IsoInstant, nowUtc } from '@pms/platform/time';
import { createApp } from './app';
import { addPerson, addRole, addSession, prepareDb, spa, testEnv, type TestEnv } from './test-fixtures';

const db = env.DB;
beforeAll(() => prepareDb(db));

const ago = (ms: number): IsoInstant => addMs(nowUtc(), -ms);
const MIN = 60_000;

async function call(e: TestEnv, path: string, init: RequestInit = {}): Promise<Response> {
  return createApp(e).request(`https://pms.test${path}`, init, e);
}

async function sessionRow(sid: string, e: TestEnv) {
  const { sessionIdHash } = await import('@pms/access');
  const h = await sessionIdHash(sid, e.SESSION_PEPPER ?? '');
  return { h, row: await db.prepare('SELECT * FROM session WHERE id_hash = ?1').bind(h).first<Record<string, unknown>>() };
}

describe('API-005 GET /api/v1/session', () => {
  it('answers 401 UNAUTHENTICATED without a cookie, limited by address', async () => {
    const e = testEnv(db);
    const res = await call(e, '/api/v1/session', { headers: spa() });
    expect(res.status).toBe(401);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
    expect(e.RL_API.keys).toEqual(['ip:192.0.2.10']);
  });

  it('returns the contract Session for a live session, keyed per session', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    await addRole(db, person.id, 'leadership_viewer');
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const res = await call(e, '/api/v1/session', { headers: spa(sid) });
    expect(res.status).toBe(200);
    const body = Session.parse(await res.json());
    expect(body.person).toEqual({ id: person.id, displayName: expect.stringMatching(/^Synthetic /), status: 'active' });
    expect(body.roles).toEqual([{ role: 'leadership_viewer', validTo: null }]);
    expect(body).toMatchObject({ via: 'google', mode: 'normal', notice: null, stepUpUntil: null, idleLimitSeconds: 1800, capabilities: [] });
    expect(body.prefs).toEqual({ firstRunSeen: false, guideSeen: {} });
    expect(e.RL_API.keys).toHaveLength(1);
    expect(e.RL_API.keys[0]).toMatch(/^s:[0-9a-f]{32}$/);
    expect(e.RL_API.keys[0]).not.toContain(sid);
  });

  it('writes last activity only after 5 minutes (AZ-14)', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const recent = ago(4 * MIN);
    const stale = ago(6 * MIN);
    const a = await addSession(db, e.SESSION_PEPPER ?? '', person.id, { lastActivityAt: recent });
    const b = await addSession(db, e.SESSION_PEPPER ?? '', person.id, { lastActivityAt: stale });
    expect((await call(e, '/api/v1/session', { headers: spa(a) })).status).toBe(200);
    expect((await call(e, '/api/v1/session', { headers: spa(b) })).status).toBe(200);
    expect((await sessionRow(a, e)).row?.last_activity_at).toBe(recent);
    expect(Date.parse(String((await sessionRow(b, e)).row?.last_activity_at))).toBeGreaterThan(Date.parse(stale) + 5 * MIN);
  });

  it.each([
    ['idle past 30 minutes', {}, { lastActivityAt: ago(31 * MIN) }],
    ['idle past 15 minutes when privileged', {}, { lastActivityAt: ago(16 * MIN), privileged: true }],
    ['past the 8-hour limit', {}, { absoluteExpiresAt: ago(1) }],
    ['suspended', { suspended: true }, {}],
    ['exited yesterday (IST)', { exitedOn: '2026-01-02' }, {}],
    ['marked exited', { status: 'exited' as const }, {}],
    ['before the joining date', { joinedOn: '2999-01-01' }, {}],
  ])('ends the session when %s: 401 SESSION_ENDED, row deleted, cookie cleared', async (_label, who, spec) => {
    const e = testEnv(db);
    const person = await addPerson(db, who);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id, spec);
    const res = await call(e, '/api/v1/session', { headers: spa(sid) });
    expect(res.status).toBe(401);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('SESSION_ENDED');
    expect(res.headers.get('set-cookie')).toMatch(/^__Host-pms_sid=;.*Max-Age=0/);
    expect((await sessionRow(sid, e)).row).toBeNull();
  });

  it('keeps a session through its exit date (access ends at 23:59:59 IST)', async () => {
    const e = testEnv(db);
    const { istDate } = await import('@pms/platform/time');
    const person = await addPerson(db, { exitedOn: istDate(nowUtc()) });
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    expect((await call(e, '/api/v1/session', { headers: spa(sid) })).status).toBe(200);
  });

  it('answers 401 UNAUTHENTICATED for an unknown or malformed cookie', async () => {
    const e = testEnv(db);
    const { newSessionId } = await import('@pms/access');
    for (const sid of [newSessionId(), 'not-a-session-id']) {
      const res = await call(e, '/api/v1/session', { headers: spa(sid) });
      expect(res.status).toBe(401);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('reports the step-up window while it is open (§8.4)', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const at = ago(5 * MIN);
    const open = await addSession(db, e.SESSION_PEPPER ?? '', person.id, { stepUpAt: at });
    const shut = await addSession(db, e.SESSION_PEPPER ?? '', person.id, { stepUpAt: ago(11 * MIN) });
    expect(Session.parse(await (await call(e, '/api/v1/session', { headers: spa(open) })).json()).stepUpUntil).toBe(addMs(at, 10 * MIN));
    expect(Session.parse(await (await call(e, '/api/v1/session', { headers: spa(shut) })).json()).stepUpUntil).toBeNull();
  });

  it('shows the paused-roles banner to someone on notice whose role is suspended (AZ-19)', async () => {
    const e = testEnv(db);
    const person = await addPerson(db, { status: 'on_notice' });
    await addRole(db, person.id, 'hrbp', 'suspended');
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const body = Session.parse(await (await call(e, '/api/v1/session', { headers: spa(sid) })).json());
    expect(body.person.status).toBe('on_notice');
    expect(body.roles).toEqual([]);
    expect(body.banners.rolesPaused).toBe(true);
  });

  it('refuses over the limit with 429 and Retry-After, before the session is read', async () => {
    const e = testEnv(db);
    e.RL_API.allow = false;
    const person = await addPerson(db);
    const stale = ago(6 * MIN);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id, { lastActivityAt: stale });
    const res = await call(e, '/api/v1/session', { headers: spa(sid) });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('RATE_LIMITED');
    expect((await sessionRow(sid, e)).row?.last_activity_at).toBe(stale);
  });

  it('refuses a session cookie when the pepper is missing, and never hashes with an empty one', async () => {
    const e = testEnv(db, { SESSION_PEPPER: '' });
    const { newSessionId } = await import('@pms/access');
    const res = await call(e, '/api/v1/session', { headers: spa(newSessionId()) });
    expect(res.status).toBe(500);
    expect(ApiErrorBody.parse(await res.json()).error).not.toHaveProperty('details');
  });
});

describe('API-003 POST /auth/logout', () => {
  it('refuses without the CSRF header, leaving the session', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const headers = { ...spa(sid) } as Record<string, string>;
    delete headers['X-PMS-Request'];
    const res = await call(e, '/auth/logout', { method: 'POST', headers });
    expect(res.status).toBe(403);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('FORBIDDEN');
    expect((await sessionRow(sid, e)).row).not.toBeNull();
  });

  it('refuses a cross-site request', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const res = await call(e, '/auth/logout', { method: 'POST', headers: { ...spa(sid), 'Sec-Fetch-Site': 'cross-site' } });
    expect(res.status).toBe(403);
  });

  it('deletes the session, clears the cookie and audits auth.sign_out with the actor ref', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const { h } = await sessionRow(sid, e);
    const res = await call(e, '/auth/logout', { method: 'POST', headers: spa(sid) });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/^__Host-pms_sid=;.*Max-Age=0/);
    expect((await sessionRow(sid, e)).row).toBeNull();
    const audit = await db
      .prepare('SELECT * FROM audit_event WHERE session_id_hash = ?1 AND action = ?2')
      .bind(h, 'auth.sign_out')
      .first<Record<string, unknown>>();
    expect(audit).toMatchObject({
      actor_type: 'person',
      actor_person_ref: person.ref,
      subject_person_ref: person.ref,
      decision: 'allow',
      request_id: res.headers.get('x-request-id'),
      ip_prefix: '192.0.2.0/24',
    });
    expect(e.RL_SENSITIVE.keys).toHaveLength(1);
  });

  it.each([
    ['an IPv6 address as its /48', { 'CF-Connecting-IP': '2001:db8:12:3456::1' }, '2001:db8:12::/48'],
    ['no address as the unknown prefix', { 'CF-Connecting-IP': undefined }, '0.0.0.0/24'],
  ])('records %s, which the audit writer accepts', async (_label, more, prefix) => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const { h } = await sessionRow(sid, e);
    const headers = Object.fromEntries(Object.entries({ ...spa(sid), ...more }).filter((kv): kv is [string, string] => kv[1] !== undefined));
    expect((await call(e, '/auth/logout', { method: 'POST', headers })).status).toBe(204);
    const audit = await db.prepare('SELECT ip_prefix FROM audit_event WHERE session_id_hash = ?1').bind(h).first<{ ip_prefix: string }>();
    expect(audit?.ip_prefix).toBe(prefix);
  });
});

describe('ending sessions from other batches (AZ-18, AZ-19, §8.5)', () => {
  const count = async (personId: string) =>
    (await db.prepare('SELECT count(*) AS n FROM session WHERE person_id = ?1').bind(personId).first<{ n: number }>())?.n;

  it("endSessionsStmt deletes every session of one person and nobody else's", async () => {
    const e = testEnv(db);
    const { endSessionsStmt } = await import('@pms/access');
    const [a, b] = [await addPerson(db), await addPerson(db)];
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', a.id);
    await addSession(db, e.SESSION_PEPPER ?? '', a.id, { via: 'persona' });
    await addSession(db, e.SESSION_PEPPER ?? '', b.id);
    await endSessionsStmt(db, a.id).run();
    expect([await count(a.id), await count(b.id)]).toEqual([0, 1]);
    const res = await call(e, '/api/v1/session', { headers: spa(sid) });
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
  });

  it('exitedSessionsStmt deletes the sessions of people past their exit date (IST) or marked exited, and keeps the rest', async () => {
    const e = testEnv(db);
    const { exitedSessionsStmt } = await import('@pms/access');
    const { addDays, istDate } = await import('@pms/platform/time');
    const today = istDate(nowUtc());
    const people = {
      exitedYesterday: await addPerson(db, { status: 'on_notice', exitedOn: addDays(today, -1) }),
      markedExited: await addPerson(db, { status: 'exited', exitedOn: addDays(today, 3) }),
      exitsToday: await addPerson(db, { status: 'on_notice', exitedOn: today }),
      exitsLater: await addPerson(db, { status: 'on_notice', exitedOn: addDays(today, 1) }),
      staying: await addPerson(db),
    };
    for (const p of Object.values(people)) await addSession(db, e.SESSION_PEPPER ?? '', p.id);
    await exitedSessionsStmt(db, today).run();
    const left = Object.fromEntries(await Promise.all(Object.entries(people).map(async ([k, p]) => [k, await count(p.id)] as const)));
    expect(left).toEqual({ exitedYesterday: 0, markedExited: 0, exitsToday: 1, exitsLater: 1, staying: 1 });
  });
});
