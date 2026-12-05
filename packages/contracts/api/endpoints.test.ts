import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { API_ENDPOINTS } from './endpoints.ts';
import { Health } from './health.ts';
import type { Endpoint } from './http.ts';
import { PERSONA_ENDPOINTS } from './persona.ts';

const all: [string, Endpoint][] = Object.entries({ ...API_ENDPOINTS, ...PERSONA_ENDPOINTS });

describe('API catalogue (08 §7.3)', () => {
  it('keeps staging-only routes out of the catalogue every environment registers (08 §A4.1a)', () => {
    for (const [key, e] of Object.entries(API_ENDPOINTS) as [string, Endpoint][]) {
      expect(e.stagingOnly, key).toBeUndefined();
      expect(e.path.startsWith('/auth/persona'), key).toBe(false);
    }
    for (const key of Object.keys(PERSONA_ENDPOINTS)) expect(key in API_ENDPOINTS, key).toBe(false);
  });

  it("keys each entry by its own 08 id", () => {
    for (const [key, e] of all) {
      expect(e.id).toBe(key);
      expect(key).toMatch(/^API-\d{3}$/);
    }
  });

  it('has one entry per method and path, under the three roots', () => {
    const routes = all.map(([, e]) => `${e.method} ${e.path}`);
    expect(new Set(routes).size).toBe(routes.length);
    for (const [key, e] of all) expect(e.path === '/healthz' || /^\/(api\/v1|auth)\//.test(e.path), key).toBe(true);
  });

  it('describes exactly the path parameters', () => {
    for (const [key, e] of all) {
      const names = [...e.path.matchAll(/:([A-Za-z]+)/g)].map((m) => m[1]);
      const shape = e.params instanceof z.ZodObject ? Object.keys(e.params.shape) : [];
      expect(shape.sort(), key).toEqual(names.sort());
    }
  });

  it('sends bodies only on writes, and redirects only on GET', () => {
    for (const [key, e] of all) {
      if (e.method === 'GET') expect(e.body, key).toBeUndefined();
      if (e.response === 'redirect') expect(e.method, key).toBe('GET');
    }
  });
});

describe('Health (API-006)', () => {
  it('carries no sync time after D10', () => {
    const health = { ok: true, db: true, quotaPct: 12.5, lastTickAt: '2027-01-04T03:31:00.000Z' };
    expect(Health.safeParse(health).success).toBe(true);
    expect(Health.safeParse({ ...health, lastSyncAt: null }).success).toBe(false);
    expect(Health.safeParse({ ...health, quotaPct: -1 }).success).toBe(false);
  });
});
