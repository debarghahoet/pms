// WI-LL-08's Google sign-in after a valid ID token, against the real schema (08 §8.2, §8.4; AZ-10 to AZ-15, AZ-26,
// AZ-27), with the fake identity provider: the link bound or touched, the session and its audit event, each
// refusal's outcome page and audit row, and the step-up's rotation. Every person, account and secret is synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { personaDirectory, sessionIdHash } from '@pms/access';
import { ApiErrorBody } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { createApp } from './app';
import {
  addLink,
  addPerson,
  addRole,
  addSession,
  authCookieOf,
  cookieOf,
  type FakeIdentity,
  fakeIdentity,
  type LinkSpec,
  type PersonSpec,
  prepareDb,
  randomSecret,
  spa,
  testEnv,
  type TestEnv,
} from './test-fixtures';
import type { FakeSignIn } from './test-fakes';

const db = env.DB;
beforeAll(() => prepareDb(db));

interface Rig {
  readonly e: TestEnv;
  readonly idp: FakeIdentity;
  call(path: string, cookies?: readonly string[]): Promise<Response>;
}

function rig(database: D1Database = db): Rig {
  const idp = fakeIdentity();
  const e = testEnv(database, { OIDC_CLIENT_ID: 'test-client', OIDC_CLIENT_SECRET: randomSecret() });
  const app = createApp(e, { personas: personaDirectory([]), identity: idp });
  return {
    e,
    idp,
    call: async (path, cookies = []) =>
      app.request(`https://pms.test${path}`, { headers: { ...spa(), ...(cookies.length > 0 ? { Cookie: cookies.join('; ') } : {}) } }, e),
  };
}

/** The token's address for a person: their work email in upper case, as the provider may report it (AZ-10). */
const emailOf = (personId: string) => `${personId.toUpperCase()}@EXAMPLE.TEST`;
const nowSecs = () => Math.floor(Date.now() / 1000);
const isoOf = (secs: number) => new Date(secs * 1000).toISOString();

/** API-001 (or API-004 with a session), a sign-in at the fake provider, then API-002 with what the browser carries. */
async function roundTrip(r: Rig, who: FakeSignIn, opts: { start?: string; sid?: string; between?: () => Promise<void> } = {}): Promise<Response> {
  const sid = opts.sid === undefined ? [] : [`__Host-pms_sid=${opts.sid}`];
  const started = await r.call(opts.start ?? '/auth/login', sid);
  expect(started.status).toBe(302);
  const auth = authCookieOf(started);
  const request = r.idp.requests.at(-1);
  if (auth === undefined || request === undefined) throw new Error('the sign-in did not start');
  const code = r.idp.issue(who);
  await opts.between?.();
  return r.call(`/auth/callback?${new URLSearchParams({ state: request.state, code }).toString()}`, [`__Host-pms_auth=${auth}`, ...sid]);
}

async function sessionOf(r: Rig, sid: string) {
  const h = await sessionIdHash(sid, r.e.SESSION_PEPPER ?? '');
  return db.prepare('SELECT * FROM session WHERE id_hash = ?1').bind(h).first<Record<string, unknown>>();
}

const linkOf = (personId: string) => db.prepare('SELECT * FROM identity_link WHERE person_id = ?1').bind(personId).first<Record<string, unknown>>();
const sessionCount = async (personId: string) => db.prepare('SELECT COUNT(*) AS n FROM session WHERE person_id = ?1').bind(personId).first('n');

/** The audit rows the response's request wrote. */
async function auditsOf(res: Response) {
  const r = await db
    .prepare(
      `SELECT action, decision, reason_code, actor_type, actor_person_ref, subject_person_ref, session_id_hash
         FROM audit_event WHERE request_id = ?1 ORDER BY seq`,
    )
    .bind(res.headers.get('x-request-id'))
    .all<Record<string, unknown>>();
  return r.results;
}

function expectOutcome(res: Response, outcome: string): void {
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe(`/no-access?reason=${outcome}`);
  expect(cookieOf(res)).toBeUndefined();
  expect(res.headers.get('set-cookie')).toMatch(/__Host-pms_auth=;.*Max-Age=0/);
}

describe('API-002 GET /auth/callback, signing in', () => {
  it('binds an unbound link on the first sign-in, opens a session and lands on the return path', async () => {
    const r = rig();
    const person = await addPerson(db);
    await addLink(db, person.id);
    const sub = uuid();
    const res = await roundTrip(r, { sub, email: emailOf(person.id) }, { start: '/auth/login?return=%2Fgoals%3Ftab%3Dmine' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/goals?tab=mine');
    expect(res.headers.get('set-cookie')).toMatch(/__Host-pms_auth=;.*Max-Age=0/);
    const sid = cookieOf(res) ?? '';
    const row = await sessionOf(r, sid);
    expect(row).toMatchObject({ person_id: person.id, via: 'google', privileged: 0, idle_limit_s: 1800, step_up_at: null, auth_time_at: null });
    expect(await linkOf(person.id)).toMatchObject({ state: 'active', google_sub: sub, bound_email: `${person.id}@example.test`, version: 2, bound_at: row?.created_at });
    expect(await auditsOf(res)).toEqual([
      {
        action: 'auth.sign_in',
        decision: 'allow',
        reason_code: null,
        actor_type: 'person',
        actor_person_ref: person.ref,
        subject_person_ref: person.ref,
        session_id_hash: row?.id_hash,
      },
    ]);
  });

  it('touches the link on a later sign-in, lands on Home and keeps auth_time', async () => {
    const r = rig();
    const person = await addPerson(db);
    const sub = uuid();
    await addLink(db, person.id, { state: 'active', sub });
    const authTime = nowSecs() - 600;
    const res = await roundTrip(r, { sub, email: emailOf(person.id), authTime });
    expect(res.headers.get('location')).toBe('/home');
    expect(await linkOf(person.id)).toMatchObject({ state: 'active', google_sub: sub, version: 2 });
    expect(await sessionOf(r, cookieOf(res) ?? '')).toMatchObject({ via: 'google', auth_time_at: isoOf(authTime) });
  });

  it('accepts a privileged person whose amr has mfa, with a 15-minute idle limit (AZ-14, AZ-27)', async () => {
    const r = rig();
    const person = await addPerson(db);
    await addRole(db, person.id, 'hr_admin');
    await addLink(db, person.id);
    const res = await roundTrip(r, { sub: uuid(), email: emailOf(person.id), amr: ['pwd', 'mfa'] });
    expect(await sessionOf(r, cookieOf(res) ?? '')).toMatchObject({ privileged: 1, idle_limit_s: 900 });
  });

  interface Refusal {
    readonly person?: PersonSpec | null;
    readonly link?: LinkSpec | null;
    readonly role?: string;
    /** The token, given the person's id and the link's sub. */
    readonly token: (personId: string, linkSub: string) => Omit<FakeSignIn, 'sub'> & { sub?: string };
    /** Whether the audit event names the person as its actor; otherwise the system, with the person as subject. */
    readonly actorIsPerson: boolean;
  }

  const cases: [string, Refusal, string, string][] = [
    [
      'an address that no longer matches the bound person (AZ-12)',
      { link: { state: 'active' }, token: (_p, sub) => ({ sub, email: 'changed@example.test' }), actorIsPerson: true },
      'unmatched',
      'email_mismatch',
    ],
    [
      'a person bound to another account (AZ-12)',
      { link: { state: 'active' }, token: (p) => ({ sub: uuid(), email: emailOf(p) }), actorIsPerson: false },
      'unmatched',
      'identity_ambiguous',
    ],
    [
      'a link awaiting a re-bind',
      { link: { state: 'rebind_pending', sub: null }, token: (p) => ({ email: emailOf(p) }), actorIsPerson: false },
      'unmatched',
      'identity_ambiguous',
    ],
    ['a person with no link row', { link: null, token: (p) => ({ email: emailOf(p) }), actorIsPerson: false }, 'unmatched', 'link_missing'],
    [
      "a disabled link (the kill switch, AZ-20), told only to the link's own account",
      { person: { suspended: true }, link: { state: 'disabled' }, token: (p, sub) => ({ sub, email: emailOf(p) }), actorIsPerson: true },
      'suspended',
      'link_disabled',
    ],
    ['a suspended person', { person: { suspended: true }, token: (p) => ({ email: emailOf(p) }), actorIsPerson: true }, 'suspended', 'suspended'],
    ['a joining date ahead', { person: { joinedOn: '2999-01-01' }, token: (p) => ({ email: emailOf(p) }), actorIsPerson: true }, 'pre_joining', 'pre_joining'],
    ['an exited person', { person: { status: 'exited' }, token: (p) => ({ email: emailOf(p) }), actorIsPerson: true }, 'no_access', 'no_access'],
    ['no access basis', { person: { basis: false }, token: (p) => ({ email: emailOf(p) }), actorIsPerson: true }, 'no_access', 'no_access'],
    [
      'a privileged person whose amr lacks mfa (AZ-27)',
      { role: 'hr_admin', token: (p) => ({ email: emailOf(p), amr: ['pwd'] }), actorIsPerson: true },
      'failed',
      'mfa_missing',
    ],
  ];

  it.each(cases)('refuses %s: the outcome page, no session, the link as it was, one denial event', async (_label, c, outcome, reason) => {
    const r = rig();
    const person = await addPerson(db, c.person ?? {});
    if (c.role !== undefined) await addRole(db, person.id, c.role);
    const linkSub = uuid();
    if (c.link !== null) await addLink(db, person.id, { state: c.link?.state ?? 'unbound', sub: c.link?.sub === null ? null : c.link === undefined ? null : linkSub });
    const before = await linkOf(person.id);
    const token = c.token(person.id, linkSub);
    const res = await roundTrip(r, { sub: uuid(), ...token });
    expectOutcome(res, outcome);
    expect(await sessionCount(person.id)).toBe(0);
    expect(await linkOf(person.id)).toEqual(before);
    expect(await auditsOf(res)).toEqual([
      {
        action: 'auth.sign_in',
        decision: 'deny',
        reason_code: reason,
        actor_type: c.actorIsPerson ? 'person' : 'system',
        actor_person_ref: c.actorIsPerson ? person.ref : null,
        subject_person_ref: person.ref,
        session_id_hash: null,
      },
    ]);
  });

  it('refuses an address no person has as no_access (the page an exited person sees), audited with no subject', async () => {
    const r = rig();
    const res = await roundTrip(r, { sub: uuid(), email: `${uuid()}@example.test` });
    expectOutcome(res, 'no_access');
    expect(await auditsOf(res)).toEqual([
      { action: 'auth.sign_in', decision: 'deny', reason_code: 'person_unknown', actor_type: 'system', actor_person_ref: null, subject_person_ref: null, session_id_hash: null },
    ]);
  });

  it('refuses while the mode is locked, except a System admin (AZ-21)', async () => {
    const r = rig();
    const member = await addPerson(db);
    const admin = await addPerson(db);
    await addRole(db, admin.id, 'system_admin');
    for (const p of [member, admin]) await addLink(db, p.id);
    // The singleton may or may not be there (a later migration inserts it): either way it is locked for this test,
    // and gone after it, which sign-in reads as normal.
    await db.prepare("INSERT OR REPLACE INTO access_mode (id, mode, created_at, updated_at) VALUES (1, 'locked', ?1, ?1)").bind('2026-01-01T00:00:00.000Z').run();
    try {
      expectOutcome(await roundTrip(r, { sub: uuid(), email: emailOf(member.id) }), 'locked');
      expect((await roundTrip(r, { sub: uuid(), email: emailOf(admin.id) })).headers.get('location')).toBe('/home');
    } finally {
      await db.prepare('DELETE FROM access_mode WHERE id = 1').run();
    }
  });

  it('shows the paused page when the daily quota is reached (UX-33)', async () => {
    const quota = new Proxy(db, {
      get(target, key) {
        if (key === 'batch') return async () => Promise.reject(new Error('D1 daily read limit exceeded'));
        const v: unknown = Reflect.get(target, key);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    const r = rig(quota);
    const person = await addPerson(db);
    await addLink(db, person.id);
    expectOutcome(await roundTrip(r, { sub: uuid(), email: emailOf(person.id) }), 'paused');
  });
});

describe('API-004 and API-002, stepping up (§8.4)', () => {
  /** A person signed in with Google: their session cookie and the link's sub. */
  async function signedIn(r: Rig, role?: string) {
    const person = await addPerson(db);
    if (role !== undefined) await addRole(db, person.id, role);
    const sub = uuid();
    await addLink(db, person.id, { state: 'active', sub });
    const res = await roundTrip(r, { sub, email: emailOf(person.id) });
    const sid = cookieOf(res);
    if (sid === undefined) throw new Error('the sign-in failed');
    return { person, sub, sid };
  }

  it('rotates the session after a fresh round trip: step_up_at = now, the same 8-hour end, the new auth_time', async () => {
    const r = rig();
    const { person, sub, sid } = await signedIn(r);
    const before = await sessionOf(r, sid);
    const authTime = nowSecs() - 3600;
    const res = await roundTrip(r, { sub, email: emailOf(person.id), authTime, amr: ['mfa'] }, { start: '/auth/step-up?return=%2Fadmin%2Fpeople', sid });
    expect(r.idp.requests.at(-1)?.mode).toBe('step_up');
    expect(res.headers.get('location')).toBe('/admin/people');
    const next = cookieOf(res) ?? '';
    expect(next).not.toBe(sid);
    expect(await sessionOf(r, sid)).toBeNull();
    const row = await sessionOf(r, next);
    expect(row).toMatchObject({
      via: 'google',
      created_at: before?.created_at,
      absolute_expires_at: before?.absolute_expires_at,
      auth_time_at: isoOf(authTime),
      step_up_at: row?.last_activity_at,
    });
    expect(await auditsOf(res)).toEqual([expect.objectContaining({ action: 'auth.step_up', decision: 'allow', actor_person_ref: person.ref, session_id_hash: row?.id_hash })]);
  });

  const refusals: [string, string | undefined, (sub: string, personId: string) => FakeSignIn, string, string][] = [
    ['another account', undefined, (_s, p) => ({ sub: uuid(), email: emailOf(p) }), 'unmatched', 'step_up_other_account'],
    ['a token issued 3 minutes ago', undefined, (s, p) => ({ sub: s, email: emailOf(p), iat: nowSecs() - 180 }), 'failed', 'step_up_stale'],
    ['amr without mfa', undefined, (s, p) => ({ sub: s, email: emailOf(p), amr: ['pwd'] }), 'failed', 'mfa_missing'],
    [
      'a privileged Google session older than 12 hours (AZ-27)',
      'hr_admin',
      (s, p) => ({ sub: s, email: emailOf(p), authTime: nowSecs() - 13 * 3600 }),
      'failed',
      'auth_time_stale',
    ],
  ];

  it.each(refusals)('refuses %s and leaves the session as it was', async (_label, role, token, outcome, reason) => {
    const r = rig();
    const { person, sub, sid } = await signedIn(r, role);
    const before = await sessionOf(r, sid);
    const res = await roundTrip(r, token(sub, person.id), { start: '/auth/step-up', sid });
    expectOutcome(res, outcome);
    expect(await sessionOf(r, sid)).toEqual(before);
    expect(await sessionCount(person.id)).toBe(1);
    expect(await auditsOf(res)).toEqual([expect.objectContaining({ action: 'auth.step_up', decision: 'deny', reason_code: reason, actor_person_ref: person.ref })]);
  });

  it('refuses when the session ended between API-004 and the callback, and clears nothing else', async () => {
    const r = rig();
    const { person, sub, sid } = await signedIn(r);
    const res = await roundTrip(r, { sub, email: emailOf(person.id) }, {
      start: '/auth/step-up',
      sid,
      between: async () => {
        await db.prepare('DELETE FROM session WHERE person_id = ?1').bind(person.id).run();
      },
    });
    expectOutcome(res, 'failed');
    expect(await sessionCount(person.id)).toBe(0);
  });

  it('refuses a Google session at API-004 in a build that does not serve Google sign-in', async () => {
    const e = testEnv(db);
    const person = await addPerson(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', person.id);
    const res = await createApp(e, { personas: personaDirectory([]) }).request('https://pms.test/auth/step-up', { headers: spa(sid) }, e);
    expect(res.status).toBe(403);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('FORBIDDEN');
  });
});
