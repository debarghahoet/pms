// Google sign-in on a database with migrations only, which is how production starts: the bootstrap admin a deploy
// names, the people that admin provisions, and everyone else's outcome pages (08 §8.2; AZ-08, AZ-10, AZ-11, AZ-27).
// No seed and no fixture person: every row here is written by the code under test. The identity provider is the
// fake; every person, address and secret is synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { GOOGLE_KEYS_URL, GOOGLE_TOKEN_URL, googleIdentity, personaDirectory, type ProvisionContext, provisionPerson, sessionIdHash } from '@pms/access';
import { ApiErrorBody, Session } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { type IsoInstant, istDate, nowUtc } from '@pms/platform/time';
import { type Bindings, createApp } from './app';
import { authCookieOf, cookieOf, type FakeIdentity, fakeIdentity, prepareDb, randomSecret, spa, testEnv, type TestEnv } from './test-fixtures';
import type { FakeSignIn } from './test-fakes';

const db = env.DB;
beforeAll(() => prepareDb(db));

/** The one allowed work domain here; every address in this file is in it. */
const DOMAIN = 'synthetic.example';
const ADMIN = 'hr.admin.a@synthetic.example';
const SECOND_ADMIN = 'hr.admin.b@synthetic.example';

interface Rig {
  readonly e: TestEnv;
  readonly idp: FakeIdentity;
  call(path: string, cookies?: readonly string[]): Promise<Response>;
}

function rig(admins = `${ADMIN}, ${SECOND_ADMIN.toUpperCase()} ,`): Rig {
  const idp = fakeIdentity();
  const e = testEnv(db, { OIDC_CLIENT_ID: 'test-client', OIDC_CLIENT_SECRET: randomSecret(), ALLOWED_HD: DOMAIN, BOOTSTRAP_ADMIN_EMAIL: admins });
  const app = createApp(e, { personas: personaDirectory([]), identity: idp });
  return {
    e,
    idp,
    call: async (path, cookies = []) =>
      app.request(`https://pms.test${path}`, { headers: { ...spa(), ...(cookies.length > 0 ? { Cookie: cookies.join('; ') } : {}) } }, e),
  };
}

/** API-001, a sign-in at the fake provider, then API-002 with what the browser carries. */
async function signIn(r: Rig, who: FakeSignIn): Promise<Response> {
  const started = await r.call('/auth/login');
  expect(started.status).toBe(302);
  const auth = authCookieOf(started);
  const request = r.idp.requests.at(-1);
  if (auth === undefined || request === undefined) throw new Error('the sign-in did not start');
  return r.call(`/auth/callback?${new URLSearchParams({ state: request.state, code: r.idp.issue(who) }).toString()}`, [`__Host-pms_auth=${auth}`]);
}

async function sessionOf(r: Rig, res: Response) {
  const sid = cookieOf(res);
  if (sid === undefined) throw new Error(`no session: ${res.headers.get('location')}`);
  const view = await r.call('/api/v1/session', [`__Host-pms_sid=${sid}`]);
  expect(view.status).toBe(200);
  return { sid, view: Session.parse(await view.json()) };
}

const personBy = (email: string) => db.prepare('SELECT * FROM person WHERE work_email = ?1').bind(email).first<Record<string, unknown>>();
const count = async (sql: string, ...binds: unknown[]) => db.prepare(sql).bind(...binds).first<number>('n');
const adminGrants = (personId: unknown) =>
  count(`SELECT COUNT(*) AS n FROM role_grant WHERE person_id = ?1 AND role = 'hr_admin' AND state = 'active'`, personId);

function expectOutcome(res: Response, outcome: string): void {
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe(`/no-access?reason=${outcome}`);
  expect(cookieOf(res)).toBeUndefined();
}

/** The admin's own request context, as the people module passes it. */
async function adminContext(now: IsoInstant = nowUtc()): Promise<ProvisionContext> {
  const admin = await db
    .prepare('SELECT p.id, r.ref FROM person p JOIN person_ref r ON r.person_id = p.id WHERE p.work_email = ?1')
    .bind(ADMIN)
    .first<{ id: string; ref: string }>();
  if (admin === null) throw new Error('the bootstrap admin has not signed in yet');
  return { now, budget: new Budget(REQUEST_LIMITS), actor: { personId: admin.id, personRef: admin.ref }, request: { requestId: uuid() } };
}

describe('an empty database', () => {
  it('starts with no person at all', async () => {
    expect(await count('SELECT COUNT(*) AS n FROM person')).toBe(0);
  });

  it('gives an unknown address in the allowed domain "no access", and makes no one', async () => {
    const r = rig();
    expectOutcome(await signIn(r, { sub: uuid(), email: 'tech.engineer.a@synthetic.example' }), 'no_access');
    expect(await count('SELECT COUNT(*) AS n FROM person')).toBe(0);
  });

  it('gives another domain "work account" before any read, a bootstrap address included', async () => {
    const r = rig();
    expectOutcome(await signIn(r, { sub: uuid(), email: 'tech.engineer.b@synthetic.example', hd: 'elsewhere.test' }), 'work_account');
    expectOutcome(await signIn(r, { sub: uuid(), email: ADMIN, hd: 'elsewhere.test' }), 'work_account');
    expectOutcome(await signIn(r, { sub: uuid(), email: ADMIN, hd: null }), 'work_account');
    expectOutcome(await signIn(r, { sub: uuid(), email: ADMIN, emailVerified: false }), 'work_account');
    expect(await count('SELECT COUNT(*) AS n FROM person')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM audit_event')).toBe(1); // the unknown address above, and nothing since
  });
});

describe('the bootstrap admin', () => {
  it('is not made from an address off the company domains, whatever organisation Google names', async () => {
    const off = 'hr.admin.c@elsewhere.test';
    const r = rig(off);
    // `hd` is the account's organisation, which the fake gives as the allowed domain; the address is not in it
    expectOutcome(await signIn(r, { sub: 'sub-off', email: off }), 'no_access');
    expect(await personBy(off)).toBeNull();
  });

  const sub = uuid();

  it('is made at the first verified sign-in, with a token that has no amr, and holds the admin capability', async () => {
    const r = rig();
    // As Google's tokens are: no amr and no auth_time. The address arrives in the case the provider chose.
    const res = await signIn(r, { sub, email: 'HR.Admin.A@synthetic.example', name: 'HR Admin A' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/home');
    const { sid, view } = await sessionOf(r, res);
    expect(view.person.displayName).toBe('HR Admin A');
    expect(view.via).toBe('google');
    expect(view.roles).toEqual([{ role: 'hr_admin', validTo: null }]);
    expect(view.capabilities).toContain('admin.people');
    expect(view.idleLimitSeconds).toBe(900);

    const person = await personBy(ADMIN);
    expect(person).toMatchObject({ status: 'active', created_via: 'bootstrap', employment_type: 'employee', joined_on: istDate(nowUtc()), suspended: 0 });
    expect(await db.prepare('SELECT state, google_sub, bound_email FROM identity_link WHERE person_id = ?1').bind(person?.id).first()).toEqual({
      state: 'active',
      google_sub: sub,
      bound_email: ADMIN,
    });
    expect(await count('SELECT COUNT(*) AS n FROM employment_period WHERE person_id = ?1 AND exited_on IS NULL', person?.id)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM org_ancestor WHERE descendant_id = ?1 AND ancestor_id = ?1 AND depth = 0', person?.id)).toBe(1);
    expect(await adminGrants(person?.id)).toBe(1);
    const h = await sessionIdHash(sid, r.e.SESSION_PEPPER ?? '');
    expect(await db.prepare('SELECT privileged, via, auth_time_at FROM session WHERE id_hash = ?1').bind(h).first()).toEqual({
      privileged: 1,
      via: 'google',
      auth_time_at: null,
    });
    const audits = await db
      .prepare('SELECT action, decision, actor_type, reason_code FROM audit_event WHERE request_id = ?1 ORDER BY seq')
      .bind(res.headers.get('x-request-id'))
      .all();
    expect(audits.results).toEqual([
      { action: 'team.joiner', decision: 'allow', actor_type: 'system', reason_code: 'bootstrap_admin' },
      { action: 'auth.sign_in', decision: 'allow', actor_type: 'person', reason_code: null },
    ]);
  });

  it('signs in again without a second person or a second grant', async () => {
    const r = rig();
    const res = await signIn(r, { sub, email: ADMIN, name: 'Another Name' });
    const { view } = await sessionOf(r, res);
    expect(view.person.displayName).toBe('HR Admin A'); // a name that is set is never replaced
    expect(await count('SELECT COUNT(*) AS n FROM person')).toBe(1);
    expect(await adminGrants((await personBy(ADMIN))?.id)).toBe(1);
  });

  it('is each address the deploy names, however many', async () => {
    const r = rig();
    const { view } = await sessionOf(r, await signIn(r, { sub: uuid(), email: SECOND_ADMIN }));
    expect(view.capabilities).toContain('admin.people');
    expect(view.person.displayName).toBe(SECOND_ADMIN); // no name in the token: the address stands in
    expect(await adminGrants((await personBy(SECOND_ADMIN))?.id)).toBe(1);
  });

  it('signs in and reads the session with neither singleton row there (a database from before they were inserted)', async () => {
    const saved = await db.batch([db.prepare('SELECT * FROM access_mode'), db.prepare('SELECT * FROM maintenance_mode')]);
    await db.batch([db.prepare('DELETE FROM access_mode'), db.prepare('DELETE FROM maintenance_mode')]);
    try {
      const r = rig();
      const { view } = await sessionOf(r, await signIn(r, { sub, email: ADMIN }));
      expect(view).toMatchObject({ mode: 'normal', notice: null });
      expect(view.capabilities).toContain('admin.people');
    } finally {
      // back as the migrations left them, for the tests after this one
      for (const [table, rows] of [['access_mode', saved[0]?.results ?? []], ['maintenance_mode', saved[1]?.results ?? []]] as const) {
        for (const row of rows as Record<string, unknown>[]) {
          const cols = Object.keys(row);
          await db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...cols.map((c) => row[c])).run();
        }
      }
    }
  });

  it('is nobody when the deploy names no one', async () => {
    const r = rig('');
    expectOutcome(await signIn(r, { sub: uuid(), email: 'hr.admin.c@synthetic.example' }), 'no_access');
    expect(await personBy('hr.admin.c@synthetic.example')).toBeNull();
  });

  it('gets the grant when the person already exists without it', async () => {
    const made = await provisionPerson(db, { workEmail: 'hr.admin.d@synthetic.example' }, await adminContext());
    if (!made.ok) throw new Error(made.refusal);
    expect(await adminGrants(made.personId)).toBe(0);
    const r = rig('hr.admin.d@synthetic.example');
    const { view } = await sessionOf(r, await signIn(r, { sub: uuid(), email: 'hr.admin.d@synthetic.example' }));
    expect(view.capabilities).toContain('admin.people');
    expect(await adminGrants(made.personId)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM person WHERE work_email = ?1', 'hr.admin.d@synthetic.example')).toBe(1);
  });
});

describe('provisionPerson', () => {
  const ids = { company: uuid(), department: uuid() };
  const T = '2026-01-01T00:00:00.000Z';

  beforeAll(async () => {
    await db.batch([
      db.prepare(`INSERT INTO org_unit (id, kind, name, source, created_at, updated_at) VALUES (?1, 'company', 'Synthetic company', 'app', ?2, ?2)`).bind(ids.company, T),
      db
        .prepare(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'department', 'Tech', ?2, 'load', ?3, ?3)`)
        .bind(ids.department, ids.company, T),
    ]);
  });

  it('makes a person who signs in, under their manager and in their department, and takes their name then', async () => {
    const ctx = await adminContext();
    const manager = await provisionPerson(db, { workEmail: 'Tech.Manager.A@synthetic.example', displayName: 'Tech Manager A', departmentId: ids.department }, ctx);
    if (!manager.ok) throw new Error(manager.refusal);
    const made = await provisionPerson(
      db,
      { workEmail: 'tech.engineer.a@synthetic.example', designation: 'Engineer', departmentId: ids.department, managerPersonId: manager.personId, allowedDomains: [DOMAIN] },
      await adminContext(),
    );
    if (!made.ok) throw new Error(made.refusal);

    const today = istDate(ctx.now);
    expect(await personBy('tech.engineer.a@synthetic.example')).toMatchObject({
      id: made.personId,
      display_name: 'tech.engineer.a@synthetic.example',
      designation: 'Engineer',
      designation_key: 'engineer',
      department_id: ids.department,
      employment_type: 'employee',
      joined_on: today,
      status: 'active',
      created_via: 'hr',
    });
    expect(await db.prepare('SELECT ref FROM person_ref WHERE person_id = ?1').bind(made.personId).first('ref')).toBe(made.personRef);
    expect(await db.prepare(`SELECT manager_person_id, kind, valid_from, valid_to FROM reporting_line WHERE person_id = ?1`).bind(made.personId).first()).toEqual({
      manager_person_id: manager.personId,
      kind: 'primary',
      valid_from: today,
      valid_to: null,
    });
    expect(await db.prepare(`SELECT org_unit_id, kind, source FROM person_org_unit WHERE person_id = ?1`).bind(made.personId).first()).toEqual({
      org_unit_id: ids.department,
      kind: 'department',
      source: 'hr',
    });
    const above = await db.prepare('SELECT ancestor_id, depth FROM org_ancestor WHERE descendant_id = ?1 ORDER BY depth').bind(made.personId).all();
    expect(above.results).toEqual([
      { ancestor_id: made.personId, depth: 0 },
      { ancestor_id: manager.personId, depth: 1 },
    ]);

    // The person signs in: an ordinary session, and the account's name replaces the address.
    const r = rig();
    const res = await signIn(r, { sub: uuid(), email: 'tech.engineer.a@synthetic.example', name: 'Tech Engineer A' });
    const { view } = await sessionOf(r, res);
    expect(view.person).toMatchObject({ id: made.personId, displayName: 'Tech Engineer A', status: 'active' });
    expect(view.roles).toEqual([]);
    expect(view.capabilities).not.toContain('admin.people');
    expect(view.idleLimitSeconds).toBe(1800);
    // The manager is one through the line alone.
    const m = await sessionOf(r, await signIn(r, { sub: uuid(), email: 'tech.manager.a@synthetic.example' }));
    expect(m.view.person.displayName).toBe('Tech Manager A');
    expect(m.view.capabilities).toContain('team.my_team');
  });

  it('marks the invitation accepted at the sign-in it led to', async () => {
    const ctx = await adminContext();
    const made = await provisionPerson(db, { workEmail: 'product.manager.a@synthetic.example' }, ctx);
    if (!made.ok) throw new Error(made.refusal);
    await db
      .prepare(`INSERT INTO ws_invitation (id, person_id, email, invited_by_person_id, invited_at, send_state) VALUES (?1, ?2, ?3, ?4, ?5, 'not_configured')`)
      .bind(uuid(), made.personId, 'product.manager.a@synthetic.example', ctx.actor.personId, ctx.now)
      .run();
    const r = rig();
    const res = await signIn(r, { sub: uuid(), email: 'product.manager.a@synthetic.example' });
    expect(cookieOf(res)).toBeDefined();
    const accepted = await db.prepare('SELECT accepted_at FROM ws_invitation WHERE person_id = ?1').bind(made.personId).first<string>('accepted_at');
    expect(accepted).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('keeps someone with a later joining date out until that day', async () => {
    const made = await provisionPerson(db, { workEmail: 'marketing.joiner.a@synthetic.example', joinedOn: '2099-01-01' }, await adminContext());
    expect(made.ok).toBe(true);
    const r = rig();
    expectOutcome(await signIn(r, { sub: uuid(), email: 'marketing.joiner.a@synthetic.example' }), 'pre_joining');
  });

  it('grants the roles given, each with its approval', async () => {
    const made = await provisionPerson(
      db,
      { workEmail: 'hr.partner.a@synthetic.example', roles: [{ role: 'hr_admin' }, { role: 'hrbp', scope: [ids.department] }] },
      await adminContext(),
    );
    if (!made.ok) throw new Error(made.refusal);
    const grants = await db
      .prepare(
        `SELECT g.role, g.scope_kind, g.scope_json, g.state, g.bootstrap, a.state AS approval, a.decided_reason_code AS why
           FROM role_grant g JOIN approval a ON a.id = g.approval_id WHERE g.person_id = ?1 ORDER BY g.role`,
      )
      .bind(made.personId)
      .all();
    expect(grants.results).toEqual([
      { role: 'hr_admin', scope_kind: 'global', scope_json: '[]', state: 'active', bootstrap: 0, approval: 'approved', why: 'workspace_admin' },
      { role: 'hrbp', scope_kind: 'departments', scope_json: JSON.stringify([ids.department]), state: 'active', bootstrap: 0, approval: 'approved', why: 'workspace_admin' },
    ]);
    const r = rig();
    const { view } = await sessionOf(r, await signIn(r, { sub: uuid(), email: 'hr.partner.a@synthetic.example' }));
    expect(view.capabilities).toContain('admin.people');
  });

  it.each([
    ['an address already used', { workEmail: ' TECH.engineer.a@synthetic.example ' }, 'email_in_use'],
    ['no address', { workEmail: 'not-an-address' }, 'email_invalid'],
    ['a domain that can never sign in', { workEmail: 'new.a@synthetic.example', allowedDomains: ['elsewhere.test'] }, 'email_domain_not_allowed'],
    ['a manager who does not exist', { workEmail: 'new.a@synthetic.example', managerPersonId: uuid() }, 'manager_not_found'],
    ['a department that does not exist', { workEmail: 'new.a@synthetic.example', departmentId: uuid() }, 'department_not_found'],
    ['a unit that is not a department', { workEmail: 'new.a@synthetic.example', departmentId: ids.company }, 'department_not_found'],
    ['a joining date that is not a date', { workEmail: 'new.a@synthetic.example', joinedOn: '2026-02-30' }, 'joining_date_invalid'],
    ['a name too long', { workEmail: 'new.a@synthetic.example', displayName: 'n'.repeat(121) }, 'name_invalid'],
    ['a scoped role without its scope', { workEmail: 'new.a@synthetic.example', roles: [{ role: 'hrbp' as const }] }, 'role_invalid'],
    ['a role twice', { workEmail: 'new.a@synthetic.example', roles: [{ role: 'hr_admin' as const }, { role: 'hr_admin' as const }] }, 'role_invalid'],
  ])('refuses %s and writes nothing', async (_what, input, refusal) => {
    const before = await count('SELECT COUNT(*) AS n FROM person');
    expect(await provisionPerson(db, input, await adminContext())).toEqual({ ok: false, refusal });
    expect(await count('SELECT COUNT(*) AS n FROM person')).toBe(before);
    expect(await personBy('new.a@synthetic.example')).toBeNull();
  });
});

describe('a deploy without its OAuth client', () => {
  // A client secret of the shape and length the provider issues (35 characters), made here and never written down.
  const FULL = { OIDC_CLIENT_ID: 'test-client', OIDC_CLIENT_SECRET: `GOCSPX-${randomSecret().slice(0, 28)}` };

  const CASES: readonly (readonly [string, Partial<Bindings>, readonly (keyof Bindings)[]])[] = [
    ['no client id or secret', {}, []],
    ['a client id alone', { OIDC_CLIENT_ID: 'test-client' }, []],
    ['no cookie key', FULL, ['COOKIE_KEY']],
    ['a cookie key that is not 32 bytes of base64', { ...FULL, COOKIE_KEY: 'a'.repeat(64) }, []],
    ['no session pepper', FULL, ['SESSION_PEPPER']],
    ['no sign-in limiter', FULL, ['RL_SIGNIN']],
    ['a placeholder origin', { ...FULL, APP_ORIGIN: 'https://pms-web.<account-subdomain>.workers.dev' }, []],
    ['a placeholder domain list', { ...FULL, ALLOWED_HD: '<company-domain>' }, []],
  ];

  it.each(CASES)('with %s: has no sign-in routes, says so, and still serves', async (_what, more, without) => {
    const e: Partial<Bindings> = testEnv(db, more);
    for (const name of without) delete e[name];
    const app = createApp(e); // the deployed build's own dependencies
    for (const path of ['/auth/login', '/auth/callback?state=s&code=c']) {
      const res = await app.request(`https://pms.test${path}`, { headers: spa() }, e);
      expect(res.status).toBe(404);
      expect(ApiErrorBody.parse(await res.json()).error.code).toBe('NOT_FOUND');
    }
    const options = await app.request('https://pms.test/auth/options', { headers: spa() }, e);
    expect(options.status).toBe(200);
    expect(await options.json()).toEqual({ google: false });
    expect((await app.request('https://pms.test/healthz', {}, e)).status).toBe(200);
    expect((await app.request('https://pms.test/api/v1/session', { headers: spa() }, e)).status).toBe(401);
  });

  it.each([
    ['base64url', (k: string) => k],
    ['standard base64 with its padding', (k: string) => `${k.replace(/-/g, '+').replace(/_/g, '/')}=`],
  ])('takes a cookie key as %s, as the callback does', async (_what, form) => {
    const e = testEnv(db, { ...FULL, COOKIE_KEY: form(randomSecret()) });
    const res = await createApp(e).request('https://pms.test/auth/login', { headers: spa() }, e);
    expect(res.status).toBe(302);
    expect(authCookieOf(res)).toBeDefined();
  });

  it("with the whole configuration, serves Google's sign-in: API-001 leaves for Google with the code flow's parameters", async () => {
    const e = testEnv(db, FULL);
    const app = createApp(e);
    const options = await app.request('https://pms.test/auth/options', { headers: spa() }, e);
    expect(await options.json()).toEqual({ google: true });
    const res = await app.request('https://pms.test/auth/login?return=%2Fgoals', { headers: spa() }, e);
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location') ?? '');
    expect(`${to.origin}${to.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      client_id: 'test-client',
      redirect_uri: 'https://pms.test/auth/callback',
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
      prompt: 'select_account',
      hd: 'example.test',
    });
    for (const key of ['state', 'nonce', 'code_challenge']) expect(to.searchParams.get(key)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(to.searchParams.has('max_age')).toBe(false);
    expect(authCookieOf(res)).toBeDefined();
  });
});

describe("Google's adapter in the Worker runtime", () => {
  it('signs the bootstrap admin in through the real authorization request, exchange and key check', async () => {
    // Google's two endpoints, stood in for: a throwaway key signs the ID token the token endpoint hands back.
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    const jwk = { ...(await exportJWK(publicKey)), kid: 'key-1', alg: 'RS256', use: 'sig' };
    const address = 'hr.admin.e@synthetic.example';
    const sent: { url: string; form: Record<string, string> }[] = [];
    let nonce = '';
    const identity = googleIdentity({
      fetcher: async (url, init) => {
        sent.push({ url: url.toString(), form: Object.fromEntries(new URLSearchParams(typeof init.body === 'string' ? init.body : '')) });
        if (url.toString() === GOOGLE_KEYS_URL) return new Response(JSON.stringify({ keys: [jwk] }));
        const now = Math.floor(Date.now() / 1000);
        const idToken = await new SignJWT({ email: address, email_verified: true, hd: DOMAIN, nonce, name: 'HR Admin E' })
          .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
          .setIssuer('https://accounts.google.com')
          .setAudience('test-client')
          .setSubject('110000000000000000005')
          .setIssuedAt(now)
          .setExpirationTime(now + 3600)
          .sign(privateKey);
        return new Response(JSON.stringify({ id_token: idToken, access_token: 'unused', token_type: 'Bearer' }));
      },
    });
    const e = testEnv(db, {
      OIDC_CLIENT_ID: 'test-client',
      OIDC_CLIENT_SECRET: `GOCSPX-${randomSecret().slice(0, 28)}`,
      ALLOWED_HD: DOMAIN,
      BOOTSTRAP_ADMIN_EMAIL: address,
    });
    const app = createApp(e, { personas: personaDirectory([]), identity });
    const call = (path: string, cookie?: string) =>
      app.request(`https://pms.test${path}`, { headers: { ...spa(), ...(cookie === undefined ? {} : { Cookie: cookie }) } }, e);

    const started = await call('/auth/login');
    const to = new URL(started.headers.get('location') ?? '');
    expect(to.origin).toBe('https://accounts.google.com');
    nonce = to.searchParams.get('nonce') ?? '';
    const back = await call(
      `/auth/callback?${new URLSearchParams({ state: to.searchParams.get('state') ?? '', code: 'the-code', scope: 'email profile openid', authuser: '0' }).toString()}`,
      `__Host-pms_auth=${authCookieOf(started)}`,
    );
    expect(back.headers.get('location')).toBe('/home');
    const view = Session.parse(await (await call('/api/v1/session', `__Host-pms_sid=${cookieOf(back)}`)).json());
    expect(view.person.displayName).toBe('HR Admin E');
    expect(view.capabilities).toContain('admin.people');
    expect(sent.map((s) => s.url)).toEqual([GOOGLE_TOKEN_URL, GOOGLE_KEYS_URL]);
    expect(sent[0]?.form).toMatchObject({ grant_type: 'authorization_code', code: 'the-code', client_id: 'test-client', redirect_uri: 'https://pms.test/auth/callback' });
    // The verifier the token endpoint is sent is the one whose S256 challenge the browser carried to Google.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sent[0]?.form.code_verifier ?? ''));
    expect(btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')).toBe(to.searchParams.get('code_challenge'));
  });
});
