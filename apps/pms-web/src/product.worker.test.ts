// The scope flag (pilot branch): PRODUCT absent or empty serves the full product exactly as before and none of the pilot's
// endpoints; "pilot" serves health, sign-in, the session, an allowlist of the workspace and the pilot's own endpoints, and
// answers every other API as an unknown path; any other value fails closed, every /api/* request answering 500.
// Synthetic people and made-up secrets only.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiErrorBody, PILOT_ENDPOINTS, PILOT_KEKA_ENDPOINTS, PILOT_NOTIFY_ENDPOINTS, PILOT_ORG_ENDPOINTS } from '@pms/contracts/api';
import { personaDirectory } from '@pms/access';
import { createApp } from './app';
import { type AppDeps, VIEW_AS_ROUTES } from './http';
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

  it('serves the self feedback questions (API-386 to API-389, decision P10) in the pilot only, and to a viewing admin only as a read', () => {
    const questions = ['API-386', 'API-387', 'API-388', 'API-389'];
    expect(PILOT_IDS).toEqual(expect.arrayContaining(questions));
    expect(ids('pilot')).toEqual(expect.arrayContaining(questions));
    for (const id of questions) {
      expect(ids(undefined), id).not.toContain(id);
      expect(VIEW_AS_ROUTES.test(id), id).toBe(true); // the write routes are refused while viewing by the view-only rule, not this list
    }
  });

  it('serves the Keka dry-run report (API-403) in the pilot only', () => {
    expect(ids('pilot')).toContain('API-403');
    expect(ids(undefined)).not.toContain('API-403');
    expect(PILOT_IDS).not.toContain('API-403'); // PILOT_ENDPOINTS is the KPI and self-feedback tables; the org and Keka tables are served beside it
  });

  it('serves the open Keka mismatches (API-415) in the pilot only', () => {
    expect(ids('pilot')).toContain('API-415');
    expect(ids(undefined)).not.toContain('API-415');
  });

  it('serves the pilot departments (API-412) and the import (API-413) in the pilot only', () => {
    expect(ids('pilot')).toEqual(expect.arrayContaining(['API-412', 'API-413']));
    for (const id of ['API-412', 'API-413']) expect(ids(undefined), id).not.toContain(id);
  });

  it('serves the org tree (API-390 to API-402) in the pilot only', () => {
    const org = Object.keys(PILOT_ORG_ENDPOINTS);
    expect(org).toEqual(expect.arrayContaining(['API-390', 'API-401', 'API-402']));
    expect(ids('pilot')).toEqual(expect.arrayContaining(org));
    for (const id of org) expect(ids(undefined), id).not.toContain(id);
  });

  it('serves the notifications (API-405 to API-411, P12) in the pilot only', () => {
    const notify = Object.keys(PILOT_NOTIFY_ENDPOINTS);
    expect(notify).toEqual(['API-405', 'API-406', 'API-407', 'API-408', 'API-409', 'API-410', 'API-411']);
    expect(ids('pilot')).toEqual(expect.arrayContaining(notify));
    for (const id of notify) expect(ids(undefined), id).not.toContain(id);
  });

  it('lets a viewing admin reach every pilot id, API-370 to the last one, and nothing past it', () => {
    const pilot = [...Object.keys(PILOT_ENDPOINTS), ...Object.keys(PILOT_ORG_ENDPOINTS), ...Object.keys(PILOT_KEKA_ENDPOINTS), ...Object.keys(PILOT_NOTIFY_ENDPOINTS)];
    const last = Math.max(...pilot.map((id) => Number(id.slice(4))));
    expect(last).toBe(415);
    for (let n = 370; n <= last; n += 1) expect(VIEW_AS_ROUTES.test(`API-${n}`), `API-${n}`).toBe(true);
    for (const id of pilot) expect(VIEW_AS_ROUTES.test(id), id).toBe(true);
    for (const id of [`API-${last + 1}`, 'API-420', 'API-499', 'API-500', 'API-007', 'API-010']) expect(VIEW_AS_ROUTES.test(id), id).toBe(false);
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
    expect((await call('pilot', '/api/v1/pilot/self-feedback/questions')).status).toBe(401);
    expect((await call('pilot', '/api/v1/pilot/notifications/count')).status).toBe(401);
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
      for (const path of ['/api/v1/pilot/kpis/mine', '/api/v1/pilot/team', '/api/v1/pilot/self-feedback/mine', '/api/v1/pilot/self-feedback/questions', '/api/v1/pilot/notifications/count']) expect((await call(product, path)).status, path).toBe(404);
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
    // the org routes are served while viewing (API-400 here): the viewed person is no admin, so the route refuses by its own
    // check (403), not as an unknown path (404)
    const events = await send('/api/v1/pilot/org/keka/events', sid);
    expect(events.status).toBe(403);
    expect((await errorOf(events)).code).toBe('FORBIDDEN');
    const count = await db.prepare('SELECT COUNT(*) AS n FROM pilot_kpi WHERE title = ?1').bind('Written while viewing').first<{ n: number }>();
    expect(count?.n).toBe(0);
    // the pilot's departments (API-412) and the import (API-413) are writes, so the view-only rule refuses them first
    for (const [path, body] of [['/api/v1/pilot/org/keka/departments', { kekaDepartmentIds: [] }], ['/api/v1/pilot/org/keka/import', {}]] as const) {
      const refused = await send(path, sid, body);
      expect(refused.status, path).toBe(403);
      expect((await errorOf(refused)).details, path).toMatchObject({ guard: 'view_only' });
    }
  });
});

// The Keka webhook (pilot only): mounted when PRODUCT is "pilot" and KEKA_WEBHOOK_KEY is a real 32+ character value.
describe('the Keka webhook', () => {
  const KEY = randomSecret() + randomSecret();
  const keka = { KEKA_CLIENT_ID: 'c', KEKA_CLIENT_SECRET: 's', KEKA_API_KEY: 'a', KEKA_COMPANY_URL: 'https://acme.keka.com' };
  const body = JSON.stringify({ employeeIndentifier: 'K-1', eventType: 'Employee Birthday', subDomain: 'acme.keka.com' });
  const post = (product: string | undefined, more: Record<string, string> = {}, headers: Record<string, string> = {}) => {
    const e = testEnv(db, { ...(product === undefined ? {} : { PRODUCT: product }), ...more });
    return Promise.resolve(createApp(e, deps).request('https://pms.test/api/v1/webhooks/keka', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.10', ...headers }, body }, e)).then((res) => ({ res, e }));
  };

  it('is not there in the full build, whatever the key', async () => {
    for (const product of [undefined, '']) expect((await post(product, { KEKA_WEBHOOK_KEY: KEY, ...keka }, { 'x-pms-webhook-key': KEY })).res.status).toBe(404);
  });

  it('answers 500 for an unknown product, like every other API request', async () => {
    const { res } = await post('Pilot', { KEKA_WEBHOOK_KEY: KEY, ...keka }, { 'x-pms-webhook-key': KEY });
    expect(res.status).toBe(500);
    expect(await errorOf(res)).toMatchObject({ code: 'INTERNAL' });
  });

  it('is not there in the pilot without a real key', async () => {
    for (const key of [undefined, '', '   ', 'short-key', 'k'.repeat(31), ' '.repeat(40)]) {
      const { res } = await post('pilot', { ...(key === undefined ? {} : { KEKA_WEBHOOK_KEY: key }), ...keka }, { 'x-pms-webhook-key': key ?? 'x' });
      expect(res.status, String(key)).toBe(404);
    }
  });

  it('in the pilot with a key: 401 without or with a wrong header, 200 with the right one, on its own limiter', async () => {
    const more = { KEKA_WEBHOOK_KEY: KEY, ...keka };
    const none = await post('pilot', more);
    expect(none.res.status).toBe(401);
    expect((await post('pilot', more, { 'x-pms-webhook-key': 'nope' })).res.status).toBe(401);
    const ok = await post('pilot', more, { 'x-pms-webhook-key': KEY });
    expect(ok.res.status).toBe(200);
    expect(await ok.res.json()).toEqual({ ok: true, status: 'ignored' });
    expect(ok.e.RL_WEBHOOK.keys).toEqual(['ip:192.0.2.10']);
    expect(ok.e.RL_SENSITIVE.keys).toEqual([]);
  });

  it('is limited by RL_WEBHOOK, answers a wrong company 403 and a bad body 400, and never echoes an error\'s text', async () => {
    const more = { KEKA_WEBHOOK_KEY: KEY, ...keka };
    const limited = testEnv(db, { PRODUCT: 'pilot', ...more });
    limited.RL_WEBHOOK.allow = false;
    const res = await Promise.resolve(createApp(limited, deps).request('https://pms.test/api/v1/webhooks/keka', { method: 'POST', headers: { 'x-pms-webhook-key': KEY }, body }, limited));
    expect(res.status).toBe(429);
    const e = testEnv(db, { PRODUCT: 'pilot', ...more });
    const send = (b: string) => Promise.resolve(createApp(e, deps).request('https://pms.test/api/v1/webhooks/keka', { method: 'POST', headers: { 'x-pms-webhook-key': KEY, 'content-type': 'application/json' }, body: b }, e));
    expect((await send(body.replace('acme.keka.com', 'rival.keka.com'))).status).toBe(403);
    const bad = await send('{"eventType":');
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await bad.json())).not.toMatch(/Unexpected|JSON\.parse|SyntaxError/);
  });

  // F2: persona sign-in (the demo's shared access code) keeps Keka fully off, unless the company is a kekademo.com sandbox.
  describe('beside persona sign-in', () => {
    const persona = { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: randomSecret() };
    const more = { KEKA_WEBHOOK_KEY: KEY, ...keka, ...persona };

    it('is not mounted with real-host Keka secrets, even with the right key', async () => {
      const { res } = await post('pilot', more, { 'x-pms-webhook-key': KEY });
      expect(res.status).toBe(404);
    });

    it('refuses an admin\'s sync preview as not configured (409), and sends nothing to Keka', async () => {
      const pepper = randomSecret();
      const e = testEnv(db, { PRODUCT: 'pilot', SESSION_PEPPER: pepper, ...more });
      const admin = await addPerson(db);
      await addRole(db, admin.id, 'hr_admin');
      const sid = await addSession(db, pepper, admin.id);
      const fetched = vi.spyOn(globalThis, 'fetch');
      try {
        const res = await Promise.resolve(createApp(e, deps).request('https://pms.test/api/v1/pilot/org/keka/sync-preview', { method: 'POST', headers: { ...spa(sid), 'Content-Type': 'application/json' }, body: '{}' }, e));
        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: 'CONFLICT_STATE', details: { refusal: 'keka_not_configured' } });
        expect(fetched).not.toHaveBeenCalled();
      } finally {
        fetched.mockRestore();
      }
    });

    it('is mounted for a kekademo.com sandbox, which holds no real people', async () => {
      const sandbox = { ...more, KEKA_COMPANY_URL: 'https://acme.kekademo.com' };
      expect((await post('pilot', sandbox)).res.status).toBe(401);
      expect((await post('pilot', sandbox, { 'x-pms-webhook-key': KEY })).res.status).not.toBe(404);
    });

    it('is mounted again once persona sign-in is off (production)', async () => {
      expect((await post('pilot', { KEKA_WEBHOOK_KEY: KEY, ...keka })).res.status).toBe(401);
    });
  });

  it('names the route in its log line', async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    try {
      await post('pilot', { KEKA_WEBHOOK_KEY: KEY, ...keka }, { 'x-pms-webhook-key': KEY });
    } finally {
      spy.mockRestore();
    }
    expect(lines.some((l) => l.includes('WEBHOOK-KEKA POST /api/v1/webhooks/keka'))).toBe(true);
  });
});
