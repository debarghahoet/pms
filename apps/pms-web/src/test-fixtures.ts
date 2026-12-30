// Test only: synthetic people, sessions and bindings for pms-web's Worker tests. Secrets are made at run time and
// never written anywhere; people have no names or addresses (14 §4).
import { applyMigrations } from '../../../db/test-migrations.ts';
import { newSessionId, sessionIdHash } from '@pms/access';
import { uuid } from '@pms/platform/ids';
import { addMs, type IsoInstant, nowUtc } from '@pms/platform/time';

/** The real schema, migration 0003's `session.via` included. */
export async function prepareDb(db: D1Database): Promise<void> {
  await applyMigrations(db);
}

export {
  authCookieOf,
  cookieOf,
  FAKE_IDP,
  type FakeIdentity,
  fakeIdentity,
  fakeLimiter,
  ORIGIN,
  randomSecret,
  spa,
  testEnv,
  type TestEnv,
} from './test-fakes';

export interface PersonSpec {
  readonly id?: string;
  readonly status?: 'pre_joining' | 'active' | 'on_notice' | 'exited';
  readonly suspended?: boolean;
  readonly joinedOn?: string | null;
  readonly exitedOn?: string | null;
  /** Gives the person a roster place, an access basis (AZ-11 e); default true. */
  readonly basis?: boolean;
  /** `person.employee_number`, which a persona names (§A4.1a); none by default. */
  readonly employeeNumber?: string;
}

const T = '2026-01-01T00:00:00.000Z';

/** A person with a person_ref; `ref` is the audit actor a session of theirs writes. */
export async function addPerson(db: D1Database, spec: PersonSpec = {}): Promise<{ id: string; ref: string }> {
  const id = spec.id ?? uuid();
  const ref = uuid();
  const status = spec.status ?? 'active';
  const exitedOn = spec.exitedOn ?? (status === 'exited' ? '2026-01-02' : null);
  await db
    .prepare(
      `INSERT INTO person (id, work_email, display_name, employment_type, joined_on, exited_on, on_notice_since, status,
         suspended, created_via, created_at, updated_at, employee_number)
       VALUES (?1, ?2, ?3, 'employee', ?4, ?5, ?6, ?7, ?8, 'load', ?9, ?9, ?10)`,
    )
    // An address on the fakes' one company domain, which sign-in asks for; it reaches nobody.
    .bind(id, `${id}@example.test`, `Synthetic ${id.slice(0, 8)}`, spec.joinedOn === undefined ? '2025-01-01' : spec.joinedOn, exitedOn,
      status === 'on_notice' ? '2026-01-01' : null, status, spec.suspended ? 1 : 0, T, spec.employeeNumber ?? null)
    .run();
  await db.prepare('INSERT INTO person_ref (ref, person_id, created_at) VALUES (?1, ?2, ?3)').bind(ref, id, T).run();
  if (spec.basis ?? true) await addRosterPlace(db, id);
  return { id, ref };
}

/** One synthetic cycle, with the programme and settings rows it needs, to hold every test roster place. */
async function theCycle(db: D1Database): Promise<string> {
  const found = await db.prepare('SELECT id FROM cycle LIMIT 1').first<{ id: string }>();
  if (found !== null) return found.id;
  const [editor, programme, version, settings, cycle] = [uuid(), uuid(), uuid(), uuid(), uuid()];
  await db.batch([
    db
      .prepare(
        `INSERT INTO person (id, work_email, display_name, employment_type, joined_on, status, created_via, created_at, updated_at)
         VALUES (?1, ?2, 'Synthetic editor', 'employee', '2025-01-01', 'active', 'bootstrap', ?3, ?3)`,
      )
      .bind(editor, `${editor}@`, T),
    db.prepare(`INSERT INTO programme (id, key, kind, state, created_at, updated_at) VALUES (?1, 'test_programme', 'team', 'live', ?2, ?2)`).bind(programme, T),
    db
      .prepare(
        `INSERT INTO programme_version (id, programme_id, seq, kind, schema_version, definition_json, sha256, source_commit,
           authored_by_email, validation_json, state, created_at) VALUES (?1, ?2, 1, 'full', 1, '{}', ?3, 'test', ?4, '{}', 'draft', ?5)`,
      )
      .bind(version, programme, '0'.repeat(64), `${editor}@`, T),
    db
      .prepare(
        `INSERT INTO company_settings_version (id, seq, schema_version, values_json, state, reason, edited_by_person_id, created_at, updated_at)
         VALUES (?1, 1, 1, '{}', 'draft', 'test', ?2, ?3, ?3)`,
      )
      .bind(settings, editor, T),
    db
      .prepare(
        `INSERT INTO cycle (id, programme_id, programme_version_id, company_settings_version_id, family_key, kind, period_key, period_from,
           period_to, reference_on, state, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'test', 'checkin', '2026-01', '2026-01-01', '2026-01-31', '2026-01-31', 'open', ?5, ?5)`,
      )
      .bind(cycle, programme, version, settings, T),
  ]);
  return cycle;
}

/** A reporting line from `personId` to `managerId`: primary, open-ended and in force since 2025-01-01 by default. */
export async function addLine(
  db: D1Database,
  personId: string,
  managerId: string,
  spec: { kind?: 'primary' | 'dotted'; validFrom?: string; validTo?: string | null } = {},
): Promise<string> {
  const id = uuid();
  await db
    .prepare(
      `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'succession', ?7)`,
    )
    .bind(id, personId, managerId, spec.kind ?? 'primary', spec.validFrom ?? '2025-01-01', spec.validTo ?? null, T)
    .run();
  return id;
}

/** A cycle_participant row: a roster place, the simplest access basis (AZ-11 e). */
export async function addRosterPlace(db: D1Database, personId: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO cycle_participant (cycle_id, subject_person_id, employment_type, eligibility, frozen_at, created_at, updated_at)
       VALUES (?1, ?2, 'employee', 'eligible', ?3, ?3, ?3)`,
    )
    .bind(await theCycle(db), personId, T)
    .run();
}

/** A granted role in force, hanging off an approved approval. Never a bootstrap grant: there can be one per role, and a
 *  test file shares its database across tests. */
export async function addRole(db: D1Database, personId: string, role: string, state = 'active'): Promise<void> {
  const id = uuid();
  const approval = uuid();
  await db.batch([
    db
      .prepare(
        `INSERT INTO approval (id, kind, target_id, requested_by_person_id, approver_roles_json, approvals_needed, state, expires_at,
           created_at, updated_at) VALUES (?1, 'role_grant', ?2, ?3, '[]', 1, 'approved', ?4, ?4, ?4)`,
      )
      .bind(approval, id, personId, T),
    db
      .prepare(
        `INSERT INTO role_grant (id, person_id, role, scope_kind, scope_json, state, valid_from, requested_by_person_id, approval_id,
           bootstrap, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, '[]', ?5, '2025-01-01', ?2, ?6, 0, ?7, ?7)`,
      )
      .bind(id, personId, role, role === 'hrbp' ? 'departments' : role === 'programme_owner' ? 'programme' : 'global', state, approval, T),
  ]);
}

export interface LinkSpec {
  readonly state?: 'unbound' | 'active' | 'disabled' | 'rebind_pending';
  /** The bound Google account; null for an unbound link. */
  readonly sub?: string | null;
}

/** The person's identity link (§A1.2: every person gets one, unbound, when they are created). */
export async function addLink(db: D1Database, personId: string, spec: LinkSpec = {}): Promise<void> {
  const sub = spec.sub ?? null;
  await db
    .prepare(
      `INSERT INTO identity_link (person_id, google_sub, bound_email, state, bound_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
    )
    .bind(personId, sub, sub === null ? null : `${personId}@example.test`, spec.state ?? 'unbound', sub === null ? null : T, T)
    .run();
}

export interface SessionSpec {
  readonly createdAt?: IsoInstant;
  readonly lastActivityAt?: IsoInstant;
  readonly absoluteExpiresAt?: IsoInstant;
  readonly privileged?: boolean;
  readonly stepUpAt?: IsoInstant | null;
  readonly via?: 'google' | 'persona';
}

/** A session row as sign-in writes it; returns the cookie value. */
export async function addSession(db: D1Database, pepper: string, personId: string, spec: SessionSpec = {}): Promise<string> {
  const now = nowUtc();
  const sid = newSessionId();
  const privileged = spec.privileged ?? false;
  await db
    .prepare(
      `INSERT INTO session (id_hash, person_id, created_at, last_activity_at, absolute_expires_at, idle_limit_s, privileged, step_up_at,
         auth_time_at, ip_prefix, ua_hash, via) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, '192.0.2.0/24', ?9, ?10)`,
    )
    .bind(await sessionIdHash(sid, pepper), personId, spec.createdAt ?? now, spec.lastActivityAt ?? now,
      spec.absoluteExpiresAt ?? addMs(now, 8 * 3600_000), privileged ? 900 : 1800, privileged ? 1 : 0, spec.stepUpAt ?? null,
      '0'.repeat(64), spec.via ?? 'google')
    .run();
  return sid;
}
