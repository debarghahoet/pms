// Test only: what a workspace module's `*.worker.test.ts` starts from (docs/dev/workspace.md). A database as
// production starts (migrations only, no seed), synthetic people with reporting lines, a handler context on a fixed
// clock, and `call`, which runs one endpoint as the adapter does: it parses the input with the contract's schemas,
// gives the content keys only to an endpoint declared `content: true`, and checks the answer against the contract.
// People are role labels ("Tech Manager A") with addresses ending @synthetic.example.
//
// Two ways to get people. `createTestOrg()` makes a small organisation the way production does (the bootstrap admin,
// then `provisionPerson` for everyone the admin adds): start there. `addPerson` and its friends write single rows
// directly, for the cases production's door doesn't make: someone who left, a line that ended last month.
import { env } from 'cloudflare:test';
import { ensureBootstrapAdmin, type ProvisionPersonInput, provisionPerson } from '@pms/access';
import { type ContentKeys, contentKeys, importKeks } from '@pms/platform/crypto/content';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { applyMigrations } from '../../../db/test-migrations.ts';
import type { WsContext } from './context.ts';
import type { WsRoute } from './endpoint.ts';

/** 11:00 IST on Wednesday 9 December 2026. */
export const NOW = '2026-12-09T05:30:00.000Z' as IsoInstant;
export const TODAY = istDate(NOW);
const T = '2026-01-01T00:00:00.000Z';

/** The tests' key-encryption key: 32 bytes 0 to 31. Not a secret, and never a deployed key. */
const TEST_KEK: Readonly<Record<string, string>> = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };

let keys: ContentKeys | undefined;
let requests = 0;

/** The schema with nothing in it but what the migrations insert: call it in `beforeAll`. Storage is per test file. */
export async function setupWorkspaceDb(): Promise<D1Database> {
  await applyMigrations(env.DB);
  return env.DB;
}

/** All rows of a SELECT, for assertions on what a handler wrote. */
export async function rows<T = Record<string, unknown>>(sql: string, ...binds: unknown[]): Promise<T[]> {
  return (
    await env.DB.prepare(sql)
      .bind(...binds)
      .all<T>()
  ).results;
}

async function companyId(): Promise<string> {
  const found = await env.DB.prepare(`SELECT id FROM org_unit WHERE kind = 'company' LIMIT 1`).first<{ id: string }>();
  if (found !== null) return found.id;
  const id = uuid();
  await env.DB.prepare(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'company', 'Company', NULL, 'app', ?2, ?2)`)
    .bind(id, T)
    .run();
  return id;
}

/** A department under the company unit; returns its id. */
export async function addDepartment(name: string): Promise<string> {
  const id = uuid();
  await env.DB.prepare(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'department', ?2, ?3, 'app', ?4, ?4)`)
    .bind(id, name, await companyId(), T)
    .run();
  return id;
}

export interface TestPerson {
  readonly id: string;
  /** Their person_ref, the audit actor. */
  readonly ref: string;
  readonly email: string;
}

export interface TestPersonSpec {
  readonly departmentId?: string;
  readonly designation?: string;
  readonly status?: 'pre_joining' | 'active' | 'on_notice' | 'exited';
  readonly suspended?: boolean;
  /** Adds a primary reporting line to this manager, in force since 2025-01-01. */
  readonly managerId?: string;
  /** Gives them the hr_admin role. */
  readonly admin?: boolean;
}

/** A person named by a role label such as "Tech Manager A", with a person_ref. */
export async function addPerson(label: string, spec: TestPersonSpec = {}): Promise<TestPerson> {
  const id = uuid();
  const ref = uuid();
  const status = spec.status ?? 'active';
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${id.slice(0, 8)}@synthetic.example`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO person (id, work_email, display_name, designation, department_id, employment_type, joined_on, exited_on, on_notice_since,
         status, suspended, created_via, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 'employee', '2025-01-01', ?6, ?7, ?8, ?9, 'hr', ?10, ?10)`,
    ).bind(id, email, label, spec.designation ?? null, spec.departmentId ?? null, status === 'exited' ? '2026-06-30' : null,
      status === 'on_notice' ? '2026-11-01' : null, status, spec.suspended === true ? 1 : 0, T),
    env.DB.prepare('INSERT INTO person_ref (ref, person_id, created_at) VALUES (?1, ?2, ?3)').bind(ref, id, T),
  ]);
  if (spec.managerId !== undefined) await addLine(id, spec.managerId);
  if (spec.admin === true) await makeAdmin(id);
  return { id, ref, email };
}

/** A reporting line from `personId` to `managerId`: primary, open-ended and in force since 2025-01-01 unless said. */
export async function addLine(
  personId: string,
  managerId: string,
  spec: { readonly kind?: 'primary' | 'dotted'; readonly validFrom?: string; readonly validTo?: string | null } = {},
): Promise<string> {
  const id = uuid();
  await env.DB.prepare(
    `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'succession', ?7)`,
  )
    .bind(id, personId, managerId, spec.kind ?? 'primary', spec.validFrom ?? '2025-01-01', spec.validTo ?? null, T)
    .run();
  return id;
}

/** An hr_admin role grant in force, hanging off an approved approval. */
export async function makeAdmin(personId: string): Promise<void> {
  const id = uuid();
  const approval = uuid();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO approval (id, kind, target_id, requested_by_person_id, approver_roles_json, approvals_needed, state, expires_at,
         created_at, updated_at) VALUES (?1, 'role_grant', ?2, ?3, '[]', 1, 'approved', ?4, ?4, ?4)`,
    ).bind(approval, id, personId, T),
    env.DB.prepare(
      `INSERT INTO role_grant (id, person_id, role, scope_kind, scope_json, state, valid_from, requested_by_person_id, approval_id,
         bootstrap, created_at, updated_at) VALUES (?1, ?2, 'hr_admin', 'global', '[]', 'active', '2025-01-01', ?2, ?3, 0, ?4, ?4)`,
    ).bind(id, personId, approval, T),
  ]);
}

/**
 * A handler context for `person` on a fixed clock, with a fresh query budget, as the adapter builds it. `isAdmin` is
 * read from their role grants, as a session would. It carries no content keys: `call` adds them for an endpoint
 * declared `content: true`; pass `content: true` here only to call `seal` or `open` directly.
 */
export async function ctxFor(
  person: TestPerson | string,
  options: { readonly now?: IsoInstant; readonly content?: boolean; readonly env?: Readonly<Record<string, unknown>> } = {},
): Promise<WsContext> {
  const personId = typeof person === 'string' ? person : person.id;
  const now = options.now ?? NOW;
  const today: IsoDate = istDate(now);
  const found = await env.DB.prepare(
    `SELECT (SELECT r.ref FROM person_ref r WHERE r.person_id = ?1) AS ref,
            EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = ?1 AND g.role = 'hr_admin' AND g.state = 'active'
                     AND g.valid_from <= ?2 AND (g.valid_to IS NULL OR g.valid_to >= ?2)) AS admin`,
  )
    .bind(personId, today)
    .first<{ ref: string | null; admin: number }>();
  requests += 1;
  const base: WsContext = {
    db: env.DB,
    now,
    today,
    budget: new Budget(REQUEST_LIMITS),
    actor: { personId, isAdmin: found?.admin === 1, personRef: found?.ref ?? null },
    env: options.env ?? {},
    appOrigin: 'https://app.synthetic.example',
    request: { requestId: `test-${requests}` },
  };
  return options.content === true ? withKeys(base) : base;
}

/**
 * `ctx` with a rival: `rival` runs to its end right before the first batch that writes (an INSERT, UPDATE or DELETE), so
 * everything the request read before its write was true when it read it, and false by the time it writes. It is a race
 * run the same way every time. A request that only reads, or whose batch has no write, is not interrupted. The rival
 * runs once.
 */
export function withRivalBeforeWrite(ctx: WsContext, rival: () => Promise<unknown>): WsContext {
  const sqlOf = new WeakMap<object, string>();
  let done = false;
  const db = new Proxy(ctx.db, {
    get(target, key) {
      if (key === 'prepare') {
        return (sql: string) => {
          const stmt = target.prepare(sql);
          sqlOf.set(stmt, sql);
          const bind = stmt.bind.bind(stmt);
          stmt.bind = (...values: unknown[]) => {
            const bound = bind(...values);
            sqlOf.set(bound, sql);
            return bound;
          };
          return stmt;
        };
      }
      if (key === 'batch') {
        return async (stmts: D1PreparedStatement[]) => {
          if (!done && stmts.some((stmt) => /^\s*(INSERT|UPDATE|DELETE)\b/i.test(sqlOf.get(stmt) ?? ''))) {
            done = true;
            await rival();
          }
          return target.batch(stmts);
        };
      }
      const value = Reflect.get(target, key) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { ...ctx, db };
}

async function withKeys(ctx: WsContext): Promise<WsContext> {
  keys ??= contentKeys(await importKeks(TEST_KEK));
  return { ...ctx, keys };
}

interface Parser {
  safeParse(value: unknown): { success: true; data: unknown } | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } };
}

function parsed(schema: Parser | undefined, value: unknown, missing: unknown, onFail: 'NOT_FOUND' | 'VALIDATION_FAILED'): unknown {
  if (schema === undefined) return missing;
  const out = schema.safeParse(value);
  if (out.success) return out.data;
  if (onFail === 'NOT_FOUND') throw new AppError('NOT_FOUND', { reason: 'params_invalid' });
  throw new AppError('VALIDATION_FAILED', { details: { fields: [...new Set(out.error.issues.map((i) => i.path.map(String).join('.')))] }, reason: 'input_invalid' });
}

/**
 * Runs the endpoint `id` of a module's table as the adapter does, and returns its answer after checking it against
 * the contract's response schema (a field the contract doesn't name fails the test). `query` values are strings, as
 * they arrive in a URL. Failures throw the AppError the client would get:
 *   await expect(call(okrEndpoints, 'API-203', ctx, { params: { id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
 */
export async function call<T = unknown>(
  table: readonly WsRoute[],
  id: string,
  ctx: WsContext,
  input: { readonly params?: Record<string, string>; readonly query?: Record<string, string>; readonly body?: unknown } = {},
): Promise<T> {
  const route = table.find((r) => r.contract.id === id);
  if (route === undefined) throw new Error(`no endpoint ${id} in this table`);
  const { contract } = route;
  const params = parsed(contract.params as Parser | undefined, input.params ?? {}, {}, 'NOT_FOUND');
  const query = parsed(contract.query as Parser | undefined, input.query ?? {}, {}, 'VALIDATION_FAILED');
  const body = contract.method === 'POST' ? parsed(contract.body as Parser | undefined, input.body ?? {}, undefined, 'VALIDATION_FAILED') : undefined;
  const { keys: _unused, ...bare } = ctx;
  void _unused;
  const answer = await route.handle(route.content ? await withKeys(bare) : bare, { params, query, body });
  return (contract.response as unknown as { parse(value: unknown): unknown }).parse(answer) as T;
}

/** The organisation `createTestOrg` makes. Every person is active, with lines and grants in force from `TODAY`. */
export interface TestOrg {
  /** HR Admin A: holds hr_admin, reports to nobody and has no department, as a bootstrap admin starts. */
  readonly admin: TestPerson;
  /** Department Head A: in department A, above both managers, reports to nobody. */
  readonly head: TestPerson;
  /** Manager A: in department A, reports to the head. */
  readonly managerA: TestPerson;
  readonly reportA1: TestPerson;
  readonly reportA2: TestPerson;
  /** Manager B: in department B, reports to the head. */
  readonly managerB: TestPerson;
  readonly reportB1: TestPerson;
  /** The two departments' ids: A holds the head and Manager A's team, B holds Manager B's team. */
  readonly departments: { readonly a: string; readonly b: string };
  /**
   * A handler context for any of them at `NOW`, with the test content keys, so `seal` and `open` work on it directly.
   * (`call` still gives the keys only to an endpoint declared `content: true`, as the adapter does.)
   */
  readonly ctx: (person: TestPerson | string, options?: { readonly now?: IsoInstant; readonly env?: Readonly<Record<string, unknown>> }) => Promise<WsContext>;
}

const ORG_DOMAIN = 'synthetic.example';

/**
 * A small organisation on a database as production starts, made the way production makes it: the bootstrap admin at
 * their first sign-in (`ensureBootstrapAdmin`), two departments, then each person added by that admin with
 * `provisionPerson` from `@pms/access`, so every row sign-in and the org helpers read is there.
 *
 *   HR Admin A (hr_admin)
 *   Department Head A ── Manager A ── Report A1, Report A2      (department A)
 *                     └─ Manager B ── Report B1                 (department B)
 *
 * Call it once a test file, in `beforeAll`: it applies the migrations itself, and the addresses are fixed, so a
 * second call in the same file fails on the first address.
 */
export async function createTestOrg(): Promise<TestOrg> {
  await setupWorkspaceDb();
  const adminEmail = `hr.admin.a@${ORG_DOMAIN}`;
  await ensureBootstrapAdmin(env.DB, { email: adminEmail, name: 'HR Admin A' }, { now: NOW, request: { requestId: 'test-org-bootstrap' } }, new Budget(REQUEST_LIMITS));
  const made = await env.DB.prepare('SELECT p.id, r.ref FROM person p JOIN person_ref r ON r.person_id = p.id WHERE p.work_email = ?1')
    .bind(adminEmail)
    .first<{ id: string; ref: string }>();
  if (made === null) throw new Error('createTestOrg: the bootstrap admin was not made');
  const admin: TestPerson = { id: made.id, ref: made.ref, email: adminEmail };
  const departments = { a: await addDepartment('Department A'), b: await addDepartment('Department B') };

  const add = async (label: string, input: Omit<ProvisionPersonInput, 'workEmail' | 'displayName' | 'allowedDomains'>): Promise<TestPerson> => {
    const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@${ORG_DOMAIN}`;
    const out = await provisionPerson(env.DB, { ...input, workEmail: email, displayName: label, allowedDomains: [ORG_DOMAIN] }, await ctxFor(admin));
    if (!out.ok) throw new Error(`createTestOrg: ${label} was refused: ${out.refusal}`);
    return { id: out.personId, ref: out.personRef, email };
  };
  const head = await add('Department Head A', { departmentId: departments.a, designation: 'Head of Department' });
  const managerA = await add('Manager A', { departmentId: departments.a, designation: 'Manager', managerPersonId: head.id });
  const managerB = await add('Manager B', { departmentId: departments.b, designation: 'Manager', managerPersonId: head.id });
  const reportA1 = await add('Report A1', { departmentId: departments.a, managerPersonId: managerA.id });
  const reportA2 = await add('Report A2', { departmentId: departments.a, managerPersonId: managerA.id });
  const reportB1 = await add('Report B1', { departmentId: departments.b, managerPersonId: managerB.id });

  return {
    admin,
    head,
    managerA,
    reportA1,
    reportA2,
    managerB,
    reportB1,
    departments,
    ctx: (person, options = {}) => ctxFor(person, { ...options, content: true }),
  };
}
