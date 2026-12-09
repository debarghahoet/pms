// The workspace adapter over HTTP (docs/dev/workspace.md): the org endpoints as every build serves them, and a small
// table of its own for what they don't exercise (POST, path parameters, a body, the content keys). Every person,
// session and secret is synthetic and made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiErrorBody, Id, type WsEndpoint, WsOrgMe, WsPeopleList } from '@pms/contracts/api';
import type { WsRoute } from '@pms/workspace';
import { createApp } from '../app';
import { registerRoutes } from '../routes';
import { addLine, addPerson, addRole, addSession, prepareDb, spa, testEnv, type TestEnv } from '../test-fixtures';
import { routesFor } from './workspace';

const db = env.DB;
beforeAll(() => prepareDb(db));

/** The tests' key-encryption key: 32 bytes 0 to 31. Not a secret, and never a deployed key. */
const KEK = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };

const Echo = z.strictObject({
  personId: Id,
  isAdmin: z.boolean(),
  today: z.string(),
  appOrigin: z.string(),
  hasKeys: z.boolean(),
  hasEnv: z.boolean(),
  id: Id,
  note: z.string(),
  tag: z.string().nullable(),
});
const contract = (id: string, path: string): WsEndpoint => ({
  id: `API-${id}`,
  method: 'POST',
  path,
  params: z.strictObject({ id: Id }),
  query: z.strictObject({ tag: z.string().max(10).optional() }),
  body: z.strictObject({ note: z.string().min(1).max(20) }),
  response: Echo,
});
const echo = (id: string, path: string, content: boolean): WsRoute => ({
  contract: contract(id, path),
  content,
  handle: async (ctx, input) => {
    const { params, query, body } = input as { params: { id: string }; query: { tag?: string }; body: { note: string } };
    return {
      personId: ctx.actor.personId,
      isAdmin: ctx.actor.isAdmin,
      today: ctx.today,
      appOrigin: ctx.appOrigin,
      hasKeys: ctx.keys !== undefined,
      hasEnv: ctx.env.ENVIRONMENT === 'production',
      id: params.id,
      note: body.note,
      tag: query.tag ?? null,
    };
  },
});
const TABLE = [echo('T10', '/api/v1/test/things/:id/update', false), echo('T11', '/api/v1/test/things/:id/seal', true)];

function request(e: TestEnv, path: string, init: RequestInit = {}): Promise<Response> {
  const app = createApp(e);
  registerRoutes(app, routesFor(TABLE));
  return Promise.resolve(app.request(`https://pms.test${path}`, init, e));
}

async function signedIn(e: TestEnv, role?: string): Promise<{ id: string; sid: string }> {
  const person = await addPerson(db);
  if (role !== undefined) await addRole(db, person.id, role);
  return { id: person.id, sid: await addSession(db, e.SESSION_PEPPER ?? '', person.id) };
}

const post = (sid: string, body: unknown, more: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { ...spa(sid), 'Content-Type': 'application/json', ...more },
  body: JSON.stringify(body),
});
const THING = '2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10';
const code = async (res: Response) => ApiErrorBody.parse(await res.json()).error;

describe('API-340 and API-341 as served', () => {
  it('answers 401 without a session, limited by address', async () => {
    const e = testEnv(db);
    for (const path of ['/api/v1/org/me', '/api/v1/org/people']) {
      const res = await request(e, path, { headers: spa() });
      expect(res.status).toBe(401);
      expect((await code(res)).code).toBe('UNAUTHENTICATED');
    }
    expect(e.RL_API.keys).toEqual(['ip:192.0.2.10', 'ip:192.0.2.10']);
  });

  it('answers the signed-in person with their place in the organisation, never cached', async () => {
    const e = testEnv(db);
    const manager = await signedIn(e, 'hr_admin');
    const report = await addPerson(db);
    await addLine(db, report.id, manager.id);
    const res = await request(e, '/api/v1/org/me', { headers: spa(manager.sid) });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const me = WsOrgMe.parse(await res.json());
    expect(me.me.id).toBe(manager.id);
    expect(me.directReports.map((p) => p.id)).toEqual([report.id]);
    expect(me).toMatchObject({ manager: null, isAdmin: true, isManager: true });
    const theirs = WsOrgMe.parse(await (await request(e, '/api/v1/org/me', { headers: spa(await addSession(db, e.SESSION_PEPPER ?? '', report.id)) })).json());
    expect(theirs).toMatchObject({ manager: { id: manager.id }, directReports: [], isAdmin: false, isManager: false });
  });

  it('lists people for a picker, and refuses a query the contract does not describe', async () => {
    const e = testEnv(db);
    const { sid } = await signedIn(e);
    const list = WsPeopleList.parse(await (await request(e, '/api/v1/org/people?q=synthetic', { headers: spa(sid) })).json());
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.items.length).toBeLessThanOrEqual(50);
    const long = await request(e, `/api/v1/org/people?q=${'x'.repeat(81)}`, { headers: spa(sid) });
    expect(long.status).toBe(400);
    expect(await code(long)).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['q'] } });
    expect((await request(e, '/api/v1/org/people?limit=500', { headers: spa(sid) })).status).toBe(400);
  });

  it('answers 429 over the limit, before the session is read', async () => {
    const e = testEnv(db);
    const { sid } = await signedIn(e);
    e.RL_API.allow = false;
    const res = await request(e, '/api/v1/org/me', { headers: spa(sid) });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
  });
});

describe('the adapter on a write', () => {
  it('parses params, query and body with the contract and hands the handler its context', async () => {
    const e = testEnv(db);
    const { id, sid } = await signedIn(e);
    const res = await request(e, `/api/v1/test/things/${THING}/update?tag=a`, post(sid, { note: 'hello' }));
    expect(res.status).toBe(200);
    expect(Echo.parse(await res.json())).toEqual({
      personId: id,
      isAdmin: false,
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      appOrigin: 'https://pms.test',
      hasKeys: false, // not declared with content
      hasEnv: true,
      id: THING,
      note: 'hello',
      tag: 'a',
    });
  });

  it('refuses a write without the CSRF header or from another site, before the handler', async () => {
    const e = testEnv(db);
    const { sid } = await signedIn(e);
    const init = post(sid, { note: 'hello' });
    const bare = { ...init, headers: { ...(init.headers as Record<string, string>) } };
    delete (bare.headers as Record<string, string>)['X-PMS-Request'];
    expect((await request(e, `/api/v1/test/things/${THING}/update`, bare)).status).toBe(403);
    expect((await request(e, `/api/v1/test/things/${THING}/update`, post(sid, { note: 'hello' }, { 'Sec-Fetch-Site': 'cross-site' }))).status).toBe(403);
  });

  it('answers 404 for an id of the wrong shape, and 400 naming the fields of a bad body or query', async () => {
    const e = testEnv(db);
    const { sid } = await signedIn(e);
    const shape = await request(e, '/api/v1/test/things/not-an-id/update', post(sid, { note: 'hello' }));
    expect(shape.status).toBe(404);
    expect((await code(shape)).code).toBe('NOT_FOUND');
    const body = await request(e, `/api/v1/test/things/${THING}/update`, post(sid, { note: '', extra: 1 }));
    expect(body.status).toBe(400);
    expect(await code(body)).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: expect.arrayContaining(['note']) } });
    expect((await request(e, `/api/v1/test/things/${THING}/update?tag=${'y'.repeat(11)}`, post(sid, { note: 'hello' }))).status).toBe(400);
    const text = await request(e, `/api/v1/test/things/${THING}/update`, { ...post(sid, { note: 'hello' }), headers: { ...spa(sid), 'Content-Type': 'text/plain' } });
    expect(text.status).toBe(400);
    expect((await request(e, `/api/v1/test/things/${THING}/update`, { headers: spa(sid) })).status).toBe(404); // GET is not served
  });

  it('gives the content keys only to an endpoint declared with content, and only that endpoint needs the key set', async () => {
    const unset = testEnv(db);
    const a = await signedIn(unset);
    expect((await request(unset, `/api/v1/test/things/${THING}/update`, post(a.sid, { note: 'hello' }))).status).toBe(200);
    const refused = await request(unset, `/api/v1/test/things/${THING}/seal`, post(a.sid, { note: 'hello' }));
    expect(refused.status).toBe(500);
    expect((await code(refused)).code).toBe('INTERNAL');

    const set = testEnv(db, KEK);
    const b = await signedIn(set, 'hr_admin');
    const res = await request(set, `/api/v1/test/things/${THING}/seal`, post(b.sid, { note: 'hello' }));
    expect(res.status).toBe(200);
    expect(Echo.parse(await res.json())).toMatchObject({ hasKeys: true, isAdmin: true, personId: b.id });
  });
});
