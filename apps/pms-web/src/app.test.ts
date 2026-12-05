import { describe, expect, it } from 'vitest';
import { ApiErrorBody, Health } from '@pms/contracts/api';
import { app, createApp } from './app';
import type { Bindings } from './http';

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
