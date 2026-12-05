import { describe, expect, it } from 'vitest';
import { ApiErrorBody, Health } from '@pms/contracts/api';
import { app, contentKeyCache, createApp } from './app';
import type { Bindings } from './http';
import { randomSecret, spa, testEnv, tripwireDb } from './test-fakes';

// No secrets and no D1: the app still builds, answers the health check and refuses unknown paths (08 §7.1, AZ-09).
const env = { APP_ORIGIN: 'https://pms.test', ALLOWED_HD: 'example.test', ENVIRONMENT: 'production' } satisfies Partial<Bindings>;

describe('pms-web shell', () => {
  it('answers the health check, never cached, with the request id', async () => {
    const res = await createApp(env).request('/healthz', {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    // API-006's fields; without a database the Worker says so and still answers 200 (§7.3).
    expect(Health.parse(await res.json())).toEqual({ ok: false, db: false, quotaPct: 0, lastTickAt: null });
  });

  it.each(['/api/unknown', '/api/v1/nothing', '/auth/zzz', '/elsewhere'])('answers %s with the error envelope', async (path) => {
    const res = await createApp(env).request(path, {}, env);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = ApiErrorBody.parse(await res.json());
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBe(res.headers.get('x-request-id'));
    expect(body.error.details).toBeUndefined();
  });

  it('serves through the exported handler, as src/index.ts does', async () => {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
    const res = await app.fetch(new Request('https://pms.test/api/x'), env as Bindings, ctx);
    expect(res.status).toBe(404);
    expect(ApiErrorBody.parse(await res.json()).error.code).toBe('NOT_FOUND');
  });

  it('maps an unexpected failure to INTERNAL without detail', async () => {
    const shell = createApp(env);
    shell.get('/boom', () => {
      throw new Error('secret detail that must not leave');
    });
    const res = await shell.request('/boom', {}, env);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('secret detail');
    expect(ApiErrorBody.parse(JSON.parse(text)).error.code).toBe('INTERNAL');
  });
});

describe('the check-in routes and My tasks (WI-LL-15)', () => {
  // API-007, API-010, API-012 and API-014 to API-020, each by its method.
  const id = crypto.randomUUID();
  const CALLS = [
    ['GET', '/api/v1/me/tasks'],
    ['PATCH', `/api/v1/me/action-items/${id}`],
    ['POST', `/api/v1/assignments/${id}/start`],
    ['GET', `/api/v1/records/${id}`],
    ['PUT', `/api/v1/records/${id}/draft`],
    ['DELETE', `/api/v1/records/${id}/draft`],
    ['POST', `/api/v1/records/${id}/submit`],
    ['POST', `/api/v1/records/${id}/amend`],
    ['POST', `/api/v1/records/${id}/acknowledge`],
    ['GET', `/api/v1/records/${id}/versions/1`],
  ] as const;

  it.each(['production', 'staging'])('are served in %s, behind the API limit and the session step, before any query', async (environment) => {
    const db = tripwireDb();
    const e = testEnv(db, { ENVIRONMENT: environment, PERSONA_ACCESS_CODE: randomSecret() });
    const built = createApp(e);
    for (const [method, path] of CALLS) {
      const res = await built.request(`https://pms.test${path}`, { method, headers: spa() }, e);
      expect([method, path, res.status]).toEqual([method, path, 401]);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('UNAUTHENTICATED');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(e.RL_API.keys).toEqual(CALLS.map(() => 'ip:192.0.2.10'));
    expect(db.uses).toEqual([]);
  });
});

describe('the content keys (08 §12.1)', () => {
  const kek = { CONTENT_KEK_V1: randomSecret(), KEK_CURRENT: '1' } satisfies Partial<Bindings>;

  it('imports the keys once and keeps them', async () => {
    const keys = contentKeyCache();
    const first = keys(kek);
    expect(keys(kek)).toBe(first);
    expect((await first).keks.currentId).toBe('v1');
    expect(keys({})).toBe(first);
  });

  it('never keeps a failed import: the next call tries again', async () => {
    const keys = contentKeyCache();
    await expect(keys({ KEK_CURRENT: '1' })).rejects.toMatchObject({ code: 'INTERNAL', reason: 'crypto_kek_current_missing' });
    await expect(keys({ KEK_CURRENT: '1', CONTENT_KEK_V1: 'too-short' })).rejects.toMatchObject({ code: 'INTERNAL', reason: 'crypto_kek_invalid' });
    const ok = keys(kek);
    expect((await ok).keks.currentId).toBe('v1');
    expect(keys({})).toBe(ok);
  });
});
