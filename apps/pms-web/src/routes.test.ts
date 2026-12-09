// 08 §A4.1a test 4: production can't expose the persona sign-in. (a) The route table, four ways: only staging with
// the access code lists and answers API-163 and API-164; the other three list no persona route and answer them as
// any unknown /auth path. The production build reads its variables from wrangler.toml's top level, so a change there
// fails this test. API-163's googleSignIn is true only where Google's routes are served and configured. (b)
// Production's config itself. Runs in Node: none of this may reach D1.
import { describe, expect, it } from 'vitest';
import { personaDirectory } from '@pms/access';
import { ApiErrorBody, PersonaList } from '@pms/contracts/api';
import { PERSONAS } from '../../../db/seed/personas.ts';
import { app, createApp } from './app';
import type { AppDeps, Bindings } from './http';
import { personaEnabled, routeTable } from './routes';
import { fakeIdentity, randomSecret, spa, testEnv, tripwireDb } from './test-fakes';
import { parseToml, type TomlTable } from './test-toml';

const files = import.meta.glob<string>('../wrangler.toml', { query: '?raw', import: 'default', eager: true });
const config = parseToml(files['../wrangler.toml'] ?? '');

function table(t: TomlTable | undefined, key: string): TomlTable {
  const v = t?.[key];
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`wrangler.toml has no table ${key}`);
  return v;
}

function strings(t: TomlTable): Record<string, string> {
  return Object.fromEntries(Object.entries(t).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

/** The variables each deploy gets: the top level for production, `[env.staging.vars]` for staging (vars don't inherit). */
const VARS = {
  production: strings(table(config, 'vars')),
  staging: strings(table(table(table(config, 'env'), 'staging'), 'vars')),
};

const deps: AppDeps = {
  personas: personaDirectory([
    { key: 'tech_engineer', label: 'Tech engineer', team: 'tech', roles: [], employeeNumber: 'SYN-TEST-1' },
    { key: 'hr_admin_1', label: 'HR admin (first)', team: 'hr_and_admin', roles: ['hr_admin'], employeeNumber: 'SYN-TEST-2' },
  ]),
};

const PERSONA_IDS = ['API-163', 'API-164'];

function build(deploy: keyof typeof VARS, code: boolean, more: Partial<Bindings> = {}) {
  const db = tripwireDb();
  const env = testEnv(db, { ...(VARS[deploy] as Partial<Bindings>), ...(code ? { PERSONA_ACCESS_CODE: randomSecret() } : {}), ...more });
  return { db, env, app: createApp(env, deps) };
}

/** A response with its request id taken out, for comparing two answers. */
async function shape(res: Response) {
  const headers = [...res.headers].filter(([k]) => k !== 'x-request-id').sort(([a], [b]) => a.localeCompare(b));
  const body = ApiErrorBody.parse(await res.json());
  const error: Record<string, unknown> = { ...body.error };
  delete error.requestId;
  return { status: res.status, headers, error };
}

const wrongCode = (method: string) =>
  method === 'POST'
    ? { method, headers: { ...spa(), 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'tech_engineer', accessCode: 'not-the-code', mode: 'login' }) }
    : { method, headers: spa() };

describe('test 4a: the route table, four ways', () => {
  it('reads production from the top level and staging from [env.staging.vars]', () => {
    expect(VARS.production.ENVIRONMENT).toBe('production');
    expect(VARS.staging.ENVIRONMENT).toBe('staging');
  });

  it.each([
    ['production', false],
    ['production', true],
    ['staging', false],
  ] as const)('%s with the code %s: no persona route, and both paths answer as an unknown /auth path', async (deploy, code) => {
    const { db, env, app } = build(deploy, code);
    expect(personaEnabled(env)).toBe(false);
    const ids = routeTable(env, deps).map((r) => r.id);
    for (const id of PERSONA_IDS) expect(ids).not.toContain(id);
    for (const [method, path] of [
      ['GET', '/auth/personas'],
      ['POST', '/auth/persona'],
    ] as const) {
      const res = await app.request(`https://pms.test${path}`, wrongCode(method), env);
      const unknown = await app.request('https://pms.test/auth/zzz', wrongCode(method), env);
      expect(res.status).toBe(404);
      expect(await shape(res)).toEqual(await shape(unknown));
    }
    expect(env.RL_SIGNIN.keys).toEqual([]);
    expect(db.uses).toEqual([]);
  });

  it('staging with the code: lists API-163 and API-164 and answers them, with no query', async () => {
    const { db, env, app } = build('staging', true);
    expect(personaEnabled(env)).toBe(true);
    expect(routeTable(env, deps).map((r) => r.id)).toEqual(expect.arrayContaining(PERSONA_IDS));
    const list = await app.request('https://pms.test/auth/personas', { headers: spa() }, env);
    expect(list.status).toBe(200);
    const body = PersonaList.parse(await list.json());
    expect(body.items.map((p) => p.key)).toEqual(['tech_engineer', 'hr_admin_1']);
    expect(JSON.stringify(body)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); // never a person id
    const wrong = await app.request('https://pms.test/auth/persona', wrongCode('POST'), env);
    expect(wrong.status).toBe(401);
    expect(ApiErrorBody.parse(await wrong.json()).error.code).toBe('UNAUTHENTICATED');
    expect(env.RL_SIGNIN.keys).toEqual(['ip:192.0.2.10', 'ip:192.0.2.10']);
    expect(db.uses).toEqual([]);
  });

  // SCR-01 enables Google's button only when this build serves API-001 and API-002 and the client secret is set.
  it.each([
    ['no identity provider, no secret', false, undefined, false],
    ['no identity provider, the secret set', false, randomSecret(), false],
    ['an identity provider, no secret', true, undefined, false],
    ['an identity provider, a blank secret', true, '  ', false],
    ['an identity provider and the secret', true, randomSecret(), true],
  ] as const)('googleSignIn with %s', async (_label, withIdp, clientSecret, expected) => {
    const built: AppDeps = withIdp ? { ...deps, identity: fakeIdentity() } : deps;
    const db = tripwireDb();
    const env = testEnv(db, {
      ...(VARS.staging as Partial<Bindings>),
      PERSONA_ACCESS_CODE: randomSecret(),
      ...(clientSecret === undefined ? {} : { OIDC_CLIENT_SECRET: clientSecret }),
    });
    const app = createApp(env, built);
    const ids = routeTable(env, built).map((r) => r.id);
    expect(ids.includes('API-001')).toBe(withIdp);
    expect(ids.includes('API-002')).toBe(withIdp);
    const body = PersonaList.parse(await (await app.request('https://pms.test/auth/personas', { headers: spa() }, env)).json());
    expect(body.googleSignIn).toBe(expected);
    if (!withIdp) {
      // Not served: Google's routes answer as any unknown /auth path.
      for (const path of ['/auth/login', '/auth/callback?state=s&code=c']) {
        const res = await app.request(`https://pms.test${path}`, { headers: spa() }, env);
        expect(res.status).toBe(404);
        expect(await shape(res)).toEqual(await shape(await app.request('https://pms.test/auth/zzz', { headers: spa() }, env)));
      }
    }
    expect(db.uses).toEqual([]);
  });

  // What src/index.ts deploys: the seed's personas, and no identity provider here, since this test's configuration
  // is not one that can finish a Google sign-in (app.ts's defaultDeps), so the build serves neither of its routes.
  it.each(['production', 'staging'] as const)('the deployed handler in %s, with the code and the client secret set', async (deploy) => {
    const db = tripwireDb();
    const env = testEnv(db, {
      ...(VARS[deploy] as Partial<Bindings>),
      PERSONA_ACCESS_CODE: randomSecret(),
      OIDC_CLIENT_ID: 'client.test',
      OIDC_CLIENT_SECRET: randomSecret(),
    });
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as unknown as ExecutionContext;
    const get = async (path: string): Promise<Response> => app.fetch(new Request(`https://pms.test${path}`, { headers: spa() }), env, ctx);
    const unknown = await shape(await get('/auth/zzz'));
    const paths = ['/auth/login', '/auth/callback?state=s&code=c', ...(deploy === 'production' ? ['/auth/personas'] : [])];
    for (const path of paths) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(await shape(res)).toEqual(unknown);
    }
    if (deploy === 'staging') {
      const body = PersonaList.parse(await (await get('/auth/personas')).json());
      expect(body.googleSignIn).toBe(false);
      // Each seeded persona, in the seed's order, without its employee number (Persona is a strict object).
      expect(body.items).toEqual(PERSONAS.map(({ key, label, team, roles }) => ({ key, label, team, roles })));
    }
    expect(db.uses).toEqual([]);
  });

  it('over the sign-in limit: 429 with Retry-After, and nothing reaches D1 (T-046)', async () => {
    const { db, env, app } = build('staging', true);
    env.RL_SIGNIN.allow = false;
    for (const [method, path] of [
      ['GET', '/auth/personas'],
      ['POST', '/auth/persona'],
    ] as const) {
      const res = await app.request(`https://pms.test${path}`, wrongCode(method), env);
      expect(res.status).toBe(429);
      expect(res.headers.get('retry-after')).toBe('60');
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('RATE_LIMITED');
    }
    expect(db.uses).toEqual([]);
  });

  it('without the RL_SIGNIN binding: 500, never an unlimited sign-in, and nothing reaches D1', async () => {
    const { db, env, app } = build('staging', true);
    const unbound: Partial<Bindings> = { ...env };
    delete unbound.RL_SIGNIN;
    for (const [method, path] of [
      ['GET', '/auth/personas'],
      ['POST', '/auth/persona'],
    ] as const) {
      const res = await app.request(`https://pms.test${path}`, wrongCode(method), unbound);
      expect(res.status).toBe(500);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('INTERNAL');
    }
    expect(db.uses).toEqual([]);
  });

  it('refuses a cross-site sign-in before the code is checked', async () => {
    const { db, env, app } = build('staging', true);
    const init = wrongCode('POST');
    const res = await app.request('https://pms.test/auth/persona', { ...init, headers: { ...init.headers, 'Sec-Fetch-Site': 'cross-site' } }, env);
    expect(res.status).toBe(403);
    expect(db.uses).toEqual([]);
  });

  it('refuses a weak or blank access code: a blank one turns nothing on, a short one is a configuration fault', async () => {
    expect(personaEnabled({ ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: '   ' })).toBe(false);
    const { db, env, app } = build('staging', false, { PERSONA_ACCESS_CODE: 'short' });
    const res = await app.request('https://pms.test/auth/persona', wrongCode('POST'), env);
    expect(res.status).toBe(500);
    expect(db.uses).toEqual([]);
  });
});

describe("test 4b: production's config", () => {
  it('keeps ENVIRONMENT = "production" at the top level and "staging" under [env.staging]', () => {
    expect(table(config, 'vars').ENVIRONMENT).toBe('production');
    expect(table(table(table(config, 'env'), 'staging'), 'vars').ENVIRONMENT).toBe('staging');
  });

  it('names nothing persona-related at the top level', () => {
    const found: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (/persona/i.test(path) || (typeof v === 'string' && /persona/i.test(v))) found.push(path);
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    };
    for (const [k, v] of Object.entries(config)) if (k !== 'env') walk(v, k);
    expect(found).toEqual([]);
  });

  it('reads the TOML it understands and refuses what it does not', () => {
    expect(parseToml('a = "x" # note\n[t]\nb = { c = 1, d = [true, "#"] }\n[[u]]\ne = 2')).toEqual({
      a: 'x',
      t: { b: { c: 1, d: [true, '#'] } },
      u: [{ e: 2 }],
    });
    expect(() => parseToml('a = x')).toThrow(/line 1/);
    expect(() => parseToml('a.b = 1')).toThrow(/line 1/);
    expect(() => parseToml('a = [1,\n2]')).toThrow(/line 1/);
    expect(() => parseToml('a = 1\na = 2')).toThrow(/duplicate/);
  });
});
