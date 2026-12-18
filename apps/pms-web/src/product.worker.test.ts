// The scope flag (pilot branch): PRODUCT absent or empty serves the full product exactly as before and none of the pilot's
// endpoints; "pilot" serves health, sign-in, the session, an allowlist of the workspace and the pilot's own endpoints, and
// answers every other API as an unknown path; any other value fails closed, every /api/* request answering 500.
// Synthetic people and made-up secrets only.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, PILOT_ENDPOINTS } from '@pms/contracts/api';
import { personaDirectory } from '@pms/access';
import { createApp } from './app';
import type { AppDeps } from './http';
import { personaEnabled, productOf, routeKey, routeTable } from './routes';
import { addPerson, addRole, addSession, prepareDb, randomSecret, spa, testEnv } from './test-fixtures';

const deps: AppDeps = { personas: personaDirectory([]) };
const db = env.DB;
beforeAll(() => prepareDb(db));

const ids = (product: string | undefined, more: Record<string, string> = {}) =>
  routeTable(testEnv(db, { ...(product === undefined ? {} : { PRODUCT: product }), ...more }), deps).map((r) => r.id);
const PILOT_IDS = Object.keys(PILOT_ENDPOINTS);

describe('productOf', () => {
  it('names the full product for an absent or empty value, the pilot for "pilot", and anything else unknown', () => {
    expect(productOf({})).toBe('full');
    expect(productOf({ PRODUCT: '' })).toBe('full');
    expect(productOf({ PRODUCT: 'pilot' })).toBe('pilot');
    for (const other of ['Pilot', 'PILOT', ' pilot', 'full', 'production', 'pilot ', '0']) expect(productOf({ PRODUCT: other }), other).toBe('unknown');
  });

  it('keeps one route table per product', () => {
    const keys = [undefined, '', 'pilot', 'nope'].map((p) => routeKey(p === undefined ? {} : { PRODUCT: p }));
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe('the route table', () => {
  it('is the same with PRODUCT absent and empty, and holds none of the pilot', () => {
    const full = ids(undefined);
    expect(ids('')).toEqual(full);
    for (const id of PILOT_IDS) expect(full, id).not.toContain(id);
    for (const id of ['API-005', 'API-007', 'API-200', 'API-280', 'API-300', 'API-340', 'API-360']) expect(full, id).toContain(id);
  });

  it('is an allowlist in pilot mode: the session, org, preferences, view-as, people and the pilot', () => {
    const pilot = ids('pilot');
    expect(pilot).toEqual(expect.arrayContaining(['API-003', 'API-005', 'API-006', 'API-340', 'API-341', 'API-345', 'API-346', 'API-347', 'API-348', ...PILOT_IDS]));
    expect(pilot.filter((id) => /^API-3[0-3]\d$/.test(id)).length).toBeGreaterThan(10); // people admin: API-300 to API-314
    for (const id of ['API-007', 'API-200', 'API-220', 'API-240', 'API-260', 'API-280', 'API-330', 'API-350', 'API-360']) expect(pilot, id).not.toContain(id);
  });

  it('keeps the persona sign-in under its own guards in pilot mode', () => {
    const staging = { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: randomSecret() };
    expect(personaEnabled(testEnv(db, staging))).toBe(true);
    expect(ids('pilot', staging)).toEqual(expect.arrayContaining(['API-163', 'API-164']));
    expect(ids('pilot')).not.toContain('API-163');
  });

  it('serves nothing of the API for an unknown product', () => {
    expect(ids('Pilot')).toEqual(['API-006']);
  });
});

const call = (product: string | undefined, path: string, init: RequestInit = { headers: spa() }) => {
  const e = testEnv(db, product === undefined ? {} : { PRODUCT: product });
  return Promise.resolve(createApp(e, deps).request(`https://pms.test${path}`, init, e));
};
const errorOf = async (res: Response) => ApiErrorBody.parse(await res.json()).error;

describe('requests, signed out', () => {
  it('pilot: an endpoint of the pilot answers 401 and a goals, reviews or check-in endpoint answers 404 like an unknown path', async () => {
    expect((await call('pilot', '/api/v1/pilot/kpis/mine')).status).toBe(401);
    expect((await call('pilot', '/api/v1/org/me')).status).toBe(401);
    const unknown = await call('pilot', '/api/v1/zzz');
    expect(unknown.status).toBe(404);
    for (const path of ['/api/v1/goals/objectives', '/api/v1/reviews/mine', '/api/v1/me/tasks', '/api/v1/home', '/api/v1/insights/overview', '/api/v1/team', '/api/v1/feedback/to-give', '/api/v1/targets']) {
      const res = await call('pilot', path);
      expect(res.status, path).toBe(404);
      expect(await errorOf(res), path).toMatchObject({ code: 'NOT_FOUND' });
    }
    const checkin = await call('pilot', '/api/v1/assignments/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10/start', { method: 'POST', headers: { ...spa(), 'Content-Type': 'application/json' }, body: '{}' });
    expect(checkin.status).toBe(404);
  });

  it('default: the same goals, reviews and check-in endpoints are served (401 without a session), and the pilot answers 404', async () => {
    for (const product of [undefined, '']) {
      for (const path of ['/api/v1/goals/objectives', '/api/v1/reviews/mine', '/api/v1/me/tasks']) expect((await call(product, path)).status, path).toBe(401);
      const checkin = await call(product, '/api/v1/assignments/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10/start', { method: 'POST', headers: { ...spa(), 'Content-Type': 'application/json' }, body: '{}' });
      expect(checkin.status).toBe(401);
      for (const path of ['/api/v1/pilot/kpis/mine', '/api/v1/pilot/team', '/api/v1/pilot/self-feedback/mine']) expect((await call(product, path)).status, path).toBe(404);
    }
  });

  it('an unknown value: every /api/* request answers 500, and health still answers', async () => {
    for (const value of ['Pilot', 'nope']) {
      for (const path of ['/api/v1/session', '/api/v1/pilot/kpis/mine', '/api/v1/goals/objectives', '/api/v1/zzz']) {
        const res = await call(value, path);
        expect(res.status, `${value} ${path}`).toBe(500);
        expect(await errorOf(res)).toMatchObject({ code: 'INTERNAL' });
      }
    }
  });
});

describe('requests, signed in', () => {
  it('pilot: the session and the organisation are served, and goals and tasks stay 404', async () => {
    const pepper = randomSecret();
    const e = testEnv(db, { PRODUCT: 'pilot', SESSION_PEPPER: pepper });
    const person = await addPerson(db);
    const sid = await addSession(db, pepper, person.id);
    const app = createApp(e, deps);
    const get = (path: string) => Promise.resolve(app.request(`https://pms.test${path}`, { headers: spa(sid) }, e));
    expect((await get('/api/v1/session')).status).toBe(200);
    expect((await get('/api/v1/org/me')).status).toBe(200);
    expect((await get('/api/v1/goals/objectives')).status).toBe(404);
    expect((await get('/api/v1/me/tasks')).status).toBe(404);
  });
});

/** The tests' key-encryption key: 32 bytes 0 to 31. Not a secret, and never a deployed key. */
const KEK = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };

describe('the pilot over HTTP', () => {
  const pepper = randomSecret();
  const e = testEnv(db, { PRODUCT: 'pilot', SESSION_PEPPER: pepper, ...KEK });
  const app = createApp(e, deps);
  const send = (path: string, sid: string, body?: unknown) =>
    Promise.resolve(
      app.request(`https://pms.test${path}`, body === undefined ? { headers: spa(sid) } : { method: 'POST', headers: { ...spa(sid), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, e),
    );

  it('creates an own KPI and reads it back, and a POST without the CSRF header is refused', async () => {
    const person = await addPerson(db);
    const sid = await addSession(db, pepper, person.id);
    const made = await send('/api/v1/pilot/kpis', sid, { personId: person.id, title: 'Write the runbook', description: 'For the on-call rota.' });
    expect(made.status).toBe(200);
    const mine = await send('/api/v1/pilot/kpis/mine', sid);
    expect(mine.status).toBe(200);
    const body = (await mine.json()) as { own: { title: string; description: string }[]; assigned: unknown[] };
    expect(body.own.map((k) => [k.title, k.description])).toEqual([['Write the runbook', 'For the on-call rota.']]);
    expect(body.assigned).toEqual([]);
    const noCsrf = await app.request('https://pms.test/api/v1/pilot/kpis', { method: 'POST', headers: { Cookie: `__Host-pms_sid=${sid}`, 'Content-Type': 'application/json' }, body: '{}' }, e);
    expect(noCsrf.status).toBe(403);
  });

  it('refuses every write while an admin views as someone, and still serves the reads', async () => {
    const person = await addPerson(db);
    const admin = await addPerson(db);
    await addRole(db, admin.id, 'hr_admin');
    const sid = await addSession(db, pepper, admin.id);
    const started = await send('/api/v1/org/view-as', sid, { personId: person.id, reason: 'Checking what this person sees' });
    expect(started.status).toBe(200);
    const write = await send('/api/v1/pilot/kpis', sid, { personId: person.id, title: 'Written while viewing' });
    expect(write.status).toBe(403);
    expect((await errorOf(write)).code).toBe('FORBIDDEN');
    expect((await send('/api/v1/pilot/kpis/mine', sid)).status).toBe(200);
    expect((await send('/api/v1/goals/objectives', sid)).status).toBe(404);
    const count = await db.prepare('SELECT COUNT(*) AS n FROM pilot_kpi WHERE title = ?1').bind('Written while viewing').first<{ n: number }>();
    expect(count?.n).toBe(0);
  });
});
