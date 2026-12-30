// Admin view-as over HTTP (API-347, API-348; docs/dev/workspace.md): the real app on the real schema, migrations only,
// people made the way production makes them (the bootstrap admin, then provisionPerson). The principal is the viewed
// person's wherever it is loaded, every write is refused, the older check-in routes are off, and both ends are
// audited as the admin. Every person, session and secret is synthetic and made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ensureBootstrapAdmin, provisionPerson, sessionIdHash } from '@pms/access';
import { ApiErrorBody, EmptyBody, Session, type WsEndpoint, WsOrgMe, WsPeopleList, WsViewAsStarted, WsViewAsStopped } from '@pms/contracts/api';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { addMs, nowUtc } from '@pms/platform/time';
import type { WsRoute } from '@pms/workspace';
import { createApp } from '../app';
import { registerRoutes } from '../routes';
import { addPerson, addRole, addSession, prepareDb, spa, testEnv, type TestEnv } from '../test-fixtures';
import { routesFor } from './workspace';

const db = env.DB;
const DOMAIN = 'synthetic.example';
const MIN = 60_000;

interface Who {
  readonly id: string;
  readonly ref: string;
  readonly name: string;
}
let admin: Who;
let manager: Who;
let report: Who;
let other: Who;

async function add(label: string, managerId: string | null, roles: readonly { role: 'hr_admin' }[] = []): Promise<Who> {
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@${DOMAIN}`;
  const made = await provisionPerson(
    db,
    { workEmail: email, displayName: label, allowedDomains: [DOMAIN], managerPersonId: managerId, roles },
    { now: nowUtc(), budget: new Budget(REQUEST_LIMITS), actor: { personId: admin.id, personRef: admin.ref }, request: { requestId: 'test-view-as' } },
  );
  if (!made.ok) throw new Error(`${label}: ${made.refusal}`);
  return { id: made.personId, ref: made.personRef, name: label };
}

beforeAll(async () => {
  await prepareDb(db);
  const email = `hr.admin.a@${DOMAIN}`;
  await ensureBootstrapAdmin(db, { email, name: 'HR Admin A' }, { now: nowUtc(), request: { requestId: 'test-bootstrap' } }, new Budget(REQUEST_LIMITS));
  const row = await db
    .prepare('SELECT p.id, r.ref FROM person p JOIN person_ref r ON r.person_id = p.id WHERE p.work_email = ?1')
    .bind(email)
    .first<{ id: string; ref: string }>();
  if (row === null) throw new Error('the bootstrap admin was not made');
  admin = { ...row, name: 'HR Admin A' };
  manager = await add('Tech Manager A', null);
  report = await add('Tech Engineer A', manager.id);
  other = await add('Product Member A', null);
});

// A write that no module serves yet, so the refusal of every write is shown on a workspace route too (the adapter's own
// tests do the same). It must never run while viewing.
let reached = 0;
const WRITE: WsEndpoint = { id: 'API-290', method: 'POST', path: '/api/v1/test/things/update', body: EmptyBody, response: z.strictObject({ ok: z.boolean() }) };
// Two reads at the edge of the allow-list: API-360 (My team's dashboard) is served while viewing, API-499 (past the pilot's last id,
// API-411; no module yet) is not.
const TEAM_READ: WsEndpoint = { id: 'API-360', method: 'GET', path: '/api/v1/test/team', response: z.strictObject({ ok: z.boolean() }) };
const LATER_READ: WsEndpoint = { id: 'API-499', method: 'GET', path: '/api/v1/test/later', response: z.strictObject({ ok: z.boolean() }) };
const TABLE: WsRoute[] = [
  { contract: WRITE, content: false, handle: async () => ((reached += 1), { ok: true }) },
  { contract: TEAM_READ, content: false, handle: async () => ({ ok: true }) },
  { contract: LATER_READ, content: false, handle: async () => ({ ok: true }) },
];

function api(e: TestEnv, path: string, init: RequestInit = {}): Promise<Response> {
  const app = createApp(e);
  registerRoutes(app, routesFor(TABLE));
  return Promise.resolve(app.request(`https://pms.test${path}`, init, e));
}
const post = (sid: string, body?: unknown): RequestInit => ({
  method: 'POST',
  headers: { ...spa(sid), 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
});
const errorOf = async (res: Response) => ApiErrorBody.parse(await res.json()).error;
const sessionOf = async (e: TestEnv, sid: string) => Session.parse(await (await api(e, '/api/v1/session', { headers: spa(sid) })).json());
const meOf = async (e: TestEnv, sid: string) => WsOrgMe.parse(await (await api(e, '/api/v1/org/me', { headers: spa(sid) })).json());
const start = (e: TestEnv, sid: string, personId: string, reason = 'Checking what this person sees') =>
  api(e, '/api/v1/org/view-as', post(sid, { personId, reason }));
const stop = (e: TestEnv, sid: string) => api(e, '/api/v1/org/view-as/stop', post(sid));
const adminSession = async (e: TestEnv) => addSession(db, e.SESSION_PEPPER ?? '', admin.id);
const events = (action: string) =>
  db
    .prepare('SELECT actor_person_ref AS actor, subject_person_ref AS subject, resource_type AS resource FROM audit_event WHERE action = ?1 ORDER BY seq')
    .bind(action)
    .all<{ actor: string; subject: string; resource: string }>()
    .then((r) => r.results);

describe('starting', () => {
  it('is refused to someone who is not an admin, and starts nothing', async () => {
    const e = testEnv(db);
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', manager.id);
    const res = await start(e, sid, report.id);
    expect(res.status).toBe(403);
    expect((await errorOf(res)).code).toBe('FORBIDDEN');
    expect((await sessionOf(e, sid)).viewingAs).toBeNull();
    expect((await meOf(e, sid)).me.id).toBe(manager.id);
  });

  it('lets an admin start: the answer names the person and the 30 minutes', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const res = await start(e, sid, report.id);
    expect(res.status).toBe(200);
    const body = WsViewAsStarted.parse(await res.json());
    expect(body.person).toEqual({ id: report.id, displayName: report.name });
    expect(Date.parse(body.expiresAt) - Date.parse(body.startedAt)).toBe(30 * MIN);
    const row = await db
      .prepare('SELECT admin_person_id, target_person_id, reason, ended_at FROM ws_view_as WHERE session_id_hash = ?1')
      .bind(await sessionIdHash(sid, e.SESSION_PEPPER ?? ''))
      .first();
    expect(row).toEqual({ admin_person_id: admin.id, target_person_id: report.id, reason: 'Checking what this person sees', ended_at: null });
  });

  it.each([
    ['themselves', () => admin.id],
    ['someone who does not exist', () => '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b'],
  ])('refuses viewing as %s, naming the field', async (_label, who) => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const res = await start(e, sid, who());
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['personId'] } });
  });

  it('refuses someone who has left or is suspended', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const gone = await addPerson(db, { status: 'exited' });
    const held = await addPerson(db, { suspended: true });
    for (const who of [gone, held]) expect((await start(e, sid, who.id)).status).toBe(400);
  });

  it('wants a reason of 5 to 300 characters', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    for (const reason of ['', 'why', '   ok   ', 'x'.repeat(301)]) {
      const res = await start(e, sid, report.id, reason);
      expect(res.status, reason).toBe(400);
      expect((await errorOf(res)).details).toMatchObject({ fields: ['reason'] });
    }
    expect((await start(e, sid, report.id, 'x'.repeat(300))).status).toBe(200);
  });
});

describe('while viewing', () => {
  it('answers the session as the viewed person, and says who is really signed in', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    expect((await sessionOf(e, sid)).capabilities).toContain('workspace.admin');
    await start(e, sid, manager.id);
    const view = await sessionOf(e, sid);
    expect(view.person).toEqual({ id: manager.id, displayName: manager.name, status: 'active', pmsEmployeeId: expect.stringMatching(/^PMS-\d{5}$/) });
    expect(view.roles).toEqual([]);
    expect(view.capabilities).not.toContain('workspace.admin');
    expect(view.capabilities).toContain('workspace.manager'); // theirs: they have a direct report
    expect(view.viewingAs).toEqual({ displayName: admin.name, startedAt: expect.any(String), expiresAt: expect.any(String) });
    expect(view.stepUpUntil).toBeNull();
  });

  it('answers the org endpoints as the viewed person, with none of the admin powers', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    expect((await meOf(e, sid)).isAdmin).toBe(true);
    await start(e, sid, manager.id);
    const me = await meOf(e, sid);
    expect(me).toMatchObject({ isAdmin: false, isManager: true });
    expect(me.me.id).toBe(manager.id);
    expect(me.directReports.map((p) => p.id)).toEqual([report.id]);
    expect(WsPeopleList.parse(await (await api(e, '/api/v1/org/people', { headers: spa(sid) })).json()).items.length).toBeGreaterThan(0);
  });

  it('keeps nothing of the admin when the person viewed is an admin too: only what that person holds', async () => {
    const e = testEnv(db);
    const peer = await add('HR Admin B', null);
    await addRole(db, peer.id, 'hr_admin');
    const sid = await adminSession(e);
    await start(e, sid, peer.id);
    const me = await meOf(e, sid);
    expect(me.me.id).toBe(peer.id);
    expect(me.isAdmin).toBe(true); // theirs
    const view = await sessionOf(e, sid);
    expect(view.person.id).toBe(peer.id);
    expect(view.viewingAs?.displayName).toBe(admin.name);
    expect(await (await api(e, '/api/v1/org/me', { headers: spa(sid) })).json()).not.toHaveProperty('me.id', admin.id);
    // and still view-only, and no second viewing from inside this one
    expect((await start(e, sid, report.id)).status).toBe(403);
  });

  it('refuses a write to a workspace endpoint and to an older route: 403, view only', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    expect((await api(e, '/api/v1/test/things/update', post(sid))).status).toBe(200); // served when not viewing
    reached = 0;
    await start(e, sid, manager.id);
    const RECORD = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
    const writes: [string, string][] = [
      ['POST', '/api/v1/test/things/update'], // a workspace endpoint
      ['POST', '/api/v1/org/view-as'],
      ['POST', `/api/v1/records/${RECORD}/submit`], // the older check-in routes, each method
      ['PUT', `/api/v1/records/${RECORD}/draft`],
      ['DELETE', `/api/v1/records/${RECORD}/draft`],
      ['PATCH', `/api/v1/me/action-items/${RECORD}`],
    ];
    for (const [method, path] of writes) {
      const res = await api(e, path, { ...post(sid, { key: 'tour.everyone', value: true }), method });
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(await errorOf(res), `${method} ${path}`).toMatchObject({ code: 'FORBIDDEN', details: { guard: 'view_only' } });
    }
    expect(reached).toBe(0);
    expect((await meOf(e, sid)).me.id).toBe(manager.id); // still viewing
  });

  it('serves My team (API-360 and API-361) while viewing as a manager, and keeps a route added later off', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, manager.id);
    expect((await api(e, '/api/v1/test/team', { headers: spa(sid) })).status).toBe(200);
    const later = await api(e, '/api/v1/test/later', { headers: spa(sid) });
    expect(later.status).toBe(404);
    expect((await errorOf(later)).code).toBe('NOT_FOUND');
  });

  it('makes the older check-in routes answer NOT_FOUND, and takes Tasks out of the navigation', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const own = await api(e, '/api/v1/me/tasks', { headers: spa(sid) });
    expect(own.status).toBe(200);
    await start(e, sid, manager.id);
    const res = await api(e, '/api/v1/me/tasks', { headers: spa(sid) });
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('NOT_FOUND');
    expect((await api(e, '/api/v1/records/3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b', { headers: spa(sid) })).status).toBe(404); // a record read
    expect((await sessionOf(e, sid)).capabilities).not.toContain('tasks.checkins');
  });

  it('refuses a nested viewing, from the viewed person and from the admin alike', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, manager.id);
    const again = await start(e, sid, report.id);
    expect(again.status).toBe(403);
    expect((await sessionOf(e, sid)).person.id).toBe(manager.id);
  });

  it('is only for the session that started it', async () => {
    const e = testEnv(db);
    const first = await adminSession(e);
    const second = await adminSession(e);
    await start(e, first, manager.id);
    expect((await meOf(e, second)).me.id).toBe(admin.id);
    expect((await sessionOf(e, second)).viewingAs).toBeNull();
  });

  it('does not let a person who lost the admin role keep viewing', async () => {
    const e = testEnv(db);
    const temp = await add('HR Admin C', null);
    await addRole(db, temp.id, 'hr_admin');
    const sid = await addSession(db, e.SESSION_PEPPER ?? '', temp.id);
    await start(e, sid, report.id);
    expect((await meOf(e, sid)).me.id).toBe(report.id);
    await db.prepare(`UPDATE role_grant SET state = 'revoked', valid_to = '2025-01-02', version = version + 1 WHERE person_id = ?1`).bind(temp.id).run();
    expect((await meOf(e, sid)).me.id).toBe(temp.id);
  });

  it('falls back to the admin when the viewed person can no longer hold a session', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const leaving = await add('Tech Engineer B', manager.id);
    await start(e, sid, leaving.id);
    expect((await meOf(e, sid)).me.id).toBe(leaving.id);
    await db.prepare(`UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1`).bind(leaving.id).run();
    expect((await meOf(e, sid)).me.id).toBe(admin.id);
  });
});

describe('ending', () => {
  it('stop ends it at once, audited as the admin', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, report.id);
    const res = await stop(e, sid);
    expect(res.status).toBe(200);
    expect(WsViewAsStopped.parse(await res.json())).toEqual({ stopped: true });
    expect((await meOf(e, sid)).me.id).toBe(admin.id);
    expect((await sessionOf(e, sid)).viewingAs).toBeNull();
    const hash = await sessionIdHash(sid, e.SESSION_PEPPER ?? '');
    expect((await db.prepare('SELECT ended_at FROM ws_view_as WHERE session_id_hash = ?1').bind(hash).first<{ ended_at: string | null }>())?.ended_at).not.toBeNull();
    expect(WsViewAsStopped.parse(await (await stop(e, sid)).json())).toEqual({ stopped: false }); // a second press does no harm
  });

  it('keeps the page-shape hint in step: a viewing starts it with its end, stopping and signing out take it away', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const hintOf = (res: Response): unknown => {
      const found = (res.headers.get('set-cookie') ?? '').match(/__Host-pms_ui=([^;]*); Path=\/; Secure; SameSite=Lax/);
      return found === null ? undefined : JSON.parse(decodeURIComponent(found[1] ?? ''));
    };
    const started = await start(e, sid, report.id);
    const until = WsViewAsStarted.parse(await started.json()).expiresAt;
    expect(hintOf(started)).toEqual({ c: expect.any(Array), v: true, x: until });
    expect(hintOf(await stop(e, sid))).toEqual({ c: expect.any(Array), v: false });
    await start(e, sid, report.id, 'A second look, to sign out of');
    expect((await api(e, '/auth/logout', post(sid))).headers.get('set-cookie')).toMatch(/__Host-pms_ui=; Max-Age=0/);
  });

  it('writes both audit events, as the admin, about the viewed person', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    const before = { start: (await events('admin.view_as_start')).length, stop: (await events('admin.view_as_stop')).length };
    await start(e, sid, other.id);
    await stop(e, sid);
    const started = (await events('admin.view_as_start')).slice(before.start);
    const stopped = (await events('admin.view_as_stop')).slice(before.stop);
    expect(started).toEqual([{ actor: admin.ref, subject: other.ref, resource: 'ws_view_as' }]);
    expect(stopped).toEqual([{ actor: admin.ref, subject: other.ref, resource: 'ws_view_as' }]);
  });

  it('can start again in the same session after a stop', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, report.id);
    await stop(e, sid);
    expect((await start(e, sid, manager.id, 'A second look, after the first')).status).toBe(200);
    expect((await meOf(e, sid)).me.id).toBe(manager.id);
  });

  it('ends by itself at expiry, and the admin is themselves again', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, report.id);
    const hash = await sessionIdHash(sid, e.SESSION_PEPPER ?? '');
    const past = (m: number) => addMs(nowUtc(), -m * MIN);
    await db.prepare('UPDATE ws_view_as SET started_at = ?2, expires_at = ?3 WHERE session_id_hash = ?1').bind(hash, past(31), past(1)).run();
    expect((await meOf(e, sid)).me.id).toBe(admin.id);
    const view = await sessionOf(e, sid);
    expect(view.viewingAs).toBeNull();
    expect(view.capabilities).toContain('workspace.admin');
    expect((await stop(e, sid)).status).toBe(200); // nothing to stop, nothing harmed
  });

  it('sign-out ends it, and is audited as the admin signing out', async () => {
    const e = testEnv(db);
    const sid = await adminSession(e);
    await start(e, sid, report.id);
    const hash = await sessionIdHash(sid, e.SESSION_PEPPER ?? '');
    const before = (await events('admin.view_as_stop')).length;
    const out = await api(e, '/auth/logout', post(sid));
    expect(out.status).toBe(204);
    expect((await db.prepare('SELECT ended_at FROM ws_view_as WHERE session_id_hash = ?1').bind(hash).first<{ ended_at: string | null }>())?.ended_at).not.toBeNull();
    expect((await db.prepare('SELECT 1 FROM session WHERE id_hash = ?1').bind(hash).first())).toBeNull();
    expect((await events('admin.view_as_stop')).slice(before)).toEqual([{ actor: admin.ref, subject: report.ref, resource: 'ws_view_as' }]);
    const signedOut = await db
      .prepare(`SELECT actor_person_ref AS actor, subject_person_ref AS subject FROM audit_event WHERE action = 'auth.sign_out' AND session_id_hash = ?1`)
      .bind(hash)
      .all();
    expect(signedOut.results).toEqual([{ actor: admin.ref, subject: admin.ref }]);
  });
});
