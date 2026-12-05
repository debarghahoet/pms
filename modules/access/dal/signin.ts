// Sign-in and step-up batches (08 §8.2, §8.4, §A4.1a; AZ-11 to AZ-15, AZ-102). Callers reach these only after the
// gate has passed (a valid ID token or the persona access code), so nothing is read or written before it (AZ-13).
// A refusal after the gate is audited as its sign-in action with decision 'deny' and the outcome as reason code.
import type { PersonaSignInAuditDetails } from '@pms/contracts/api';
import { type AuditActor, type AuditDetails, auditInsert } from '@pms/audit';
import { guardExists, prepare, readBatch, runBatch, type Stmt } from '@pms/platform/db';
import { AppError, isAppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import type { Budget } from '@pms/platform/quota';
import { addMs, type IsoInstant, istDate } from '@pms/platform/time';
import { BASIS_SQL, eligibleSql, ineligibility, type Ineligible, PRIVILEGED_SQL, SYSTEM_ADMIN_SQL } from '../engine/eligibility.ts';
import { ABSOLUTE_MS, idleLimitFor, MAX_SESSIONS, type SessionPrincipal, type SessionVia } from '../engine/session.ts';
import type { RequestOrigin } from './session.ts';

/** Why a sign-in ended without a session: AZ-11's outcomes, and AZ-21's lock. */
export type SignInRefusal = Ineligible | 'locked';
export type SignInResult = { readonly ok: true } | { readonly ok: false; readonly outcome: SignInRefusal };

/** Everything a sign-in or step-up writes besides the person: the new session's hash, the instant and the origin. */
export interface SignInContext {
  readonly sessionIdHash: string;
  readonly now: IsoInstant;
  readonly origin: RequestOrigin;
}

type SignInAction = 'auth.sign_in' | 'auth.step_up' | 'auth.persona_sign_in';

/** The person as sign-in sees them, read once after the gate. */
const CANDIDATE = `SELECT p.id, p.status, p.suspended, p.joined_on, p.exited_on,
       (SELECT r.ref FROM person_ref r WHERE r.person_id = p.id) AS person_ref,
       ${BASIS_SQL} AS has_basis,
       ${PRIVILEGED_SQL} AS privileged,
       ${SYSTEM_ADMIN_SQL} AS system_admin,
       (SELECT m.mode FROM access_mode m WHERE m.id = 1) AS mode
  FROM person p WHERE p.id = :p`;

interface Candidate {
  readonly ref: string | null;
  readonly refusal: SignInRefusal | null;
  readonly privileged: boolean;
}

async function candidate(db: D1Database, personId: string, now: IsoInstant, budget: Budget): Promise<Candidate> {
  const today = istDate(now);
  const [found] = await readBatch(db, [prepare(db, CANDIDATE, { p: personId, today, now })], budget);
  const r = found?.results[0] as Record<string, unknown> | undefined;
  if (r === undefined) return { ref: null, refusal: 'no_access', privileged: false }; // not seeded, or not a person
  const ref = isUuid(r.person_ref) ? r.person_ref : null;
  const person = {
    status: String(r.status),
    suspended: r.suspended === 1,
    joinedOn: typeof r.joined_on === 'string' ? r.joined_on : null,
    exitedOn: typeof r.exited_on === 'string' ? r.exited_on : null,
  };
  let refusal: SignInRefusal | null = ineligibility(person, today) ?? (r.has_basis === 1 ? null : 'no_access');
  // AZ-21, H2: while locked, only a System admin signs in (their technical routes stay open).
  if (refusal === null && r.mode === 'locked' && r.system_admin !== 1) refusal = 'locked';
  if (refusal === null && ref === null) throw new AppError('INTERNAL', { reason: 'person_ref_missing' }); // AZ-105: every person has one
  return { ref, refusal, privileged: r.privileged === 1 };
}

function event(
  db: D1Database,
  action: SignInAction,
  actor: AuditActor,
  personId: string | null,
  ctx: SignInContext,
  outcome: { readonly decision: 'allow' } | { readonly decision: 'deny'; readonly reasonCode: SignInRefusal },
  details?: AuditDetails,
): Stmt {
  return auditInsert(
    db,
    {
      at: ctx.now,
      actor,
      // A refused attempt has no session; the hash it would have had is never stored.
      context: outcome.decision === 'allow' ? { ...ctx.origin, sessionIdHash: ctx.sessionIdHash } : ctx.origin,
      action,
      resource: { type: 'session', ids: [] },
      ...(personId === null ? {} : { subjectPersonId: personId }),
      ...outcome,
      ...(details === undefined ? {} : { details }),
    },
    { kind: 'none' },
  );
}

async function refuse(
  db: D1Database,
  action: SignInAction,
  ref: string | null,
  personId: string | null,
  outcome: SignInRefusal,
  ctx: SignInContext,
  budget: Budget,
  details?: AuditDetails,
): Promise<SignInResult> {
  const actor: AuditActor = ref === null ? { type: 'system' } : { type: 'person', ref };
  const audit = event(db, action, actor, ref === null ? null : personId, ctx, { decision: 'deny', reasonCode: outcome }, details);
  await runBatch(db, { changes: [], audit: [audit], outbox: [] }, { budget });
  return { ok: false, outcome };
}

/** §8.2's guard: the person is still eligible with a basis when the batch runs. */
function eligibleGuard(db: D1Database, personId: string, now: IsoInstant) {
  return guardExists(db, 'sign_in_ineligible', `SELECT 1 FROM person p WHERE p.id = :p AND ${eligibleSql('p')} AND ${BASIS_SQL}`, {
    p: personId,
    today: istDate(now),
  });
}

interface NewSession {
  readonly personId: string;
  readonly createdAt: IsoInstant;
  readonly absoluteExpiresAt: IsoInstant;
  readonly privileged: boolean;
  readonly stepUpAt: IsoInstant | null;
  readonly authTimeAt: IsoInstant | null;
  readonly via: SessionVia;
}

function insertSession(db: D1Database, s: NewSession, ctx: SignInContext): Stmt {
  return prepare(
    db,
    `INSERT INTO session (id_hash, person_id, created_at, last_activity_at, absolute_expires_at, idle_limit_s, privileged,
       step_up_at, auth_time_at, ip_prefix, ua_hash, via)
     VALUES (:h, :p, :createdAt, :now, :absolute, :idle, :privileged, :stepUpAt, :authTimeAt, :ipPrefix, :uaHash, :via)`,
    {
      h: ctx.sessionIdHash,
      p: s.personId,
      createdAt: s.createdAt,
      now: ctx.now,
      absolute: s.absoluteExpiresAt,
      idle: idleLimitFor(s.privileged),
      privileged: s.privileged,
      stepUpAt: s.stepUpAt,
      authTimeAt: s.authTimeAt,
      ipPrefix: ctx.origin.ipPrefix,
      uaHash: ctx.origin.uaHash,
      via: s.via,
    },
  );
}

/** AZ-14: at most 5 sessions; the oldest by created_at go, never the one just made. */
function evictStmt(db: D1Database, personId: string, keep: string): Stmt {
  return prepare(
    db,
    `DELETE FROM session WHERE person_id = :p AND id_hash IN (
       SELECT id_hash FROM session WHERE person_id = :p
        ORDER BY (id_hash = :keep) DESC, created_at DESC, id_hash DESC LIMIT -1 OFFSET ${MAX_SESSIONS})`,
    { p: personId, keep },
  );
}

/**
 * §8.2's batch for a person the gate has identified: guard → [identity-link statements] → INSERT session → evict
 * beyond 5 → audit. A guard that fails because the person changed in between is refused as "no access".
 */
async function openSession(
  db: D1Database,
  personId: string,
  action: SignInAction,
  ctx: SignInContext,
  budget: Budget,
  opts: { readonly via: SessionVia; readonly authTimeAt: IsoInstant | null; readonly link?: readonly Stmt[]; readonly details?: AuditDetails },
): Promise<SignInResult> {
  const who = await candidate(db, personId, ctx.now, budget);
  if (who.refusal !== null) return refuse(db, action, who.ref, personId, who.refusal, ctx, budget, opts.details);
  const ref = who.ref as string;
  const plan = {
    guard: eligibleGuard(db, personId, ctx.now),
    changes: [
      ...(opts.link ?? []),
      insertSession(
        db,
        {
          personId,
          createdAt: ctx.now,
          absoluteExpiresAt: addMs(ctx.now, ABSOLUTE_MS),
          privileged: who.privileged,
          stepUpAt: null,
          authTimeAt: opts.authTimeAt,
          via: opts.via,
        },
        ctx,
      ),
      evictStmt(db, personId, ctx.sessionIdHash),
    ],
    audit: [event(db, action, { type: 'person', ref }, personId, ctx, { decision: 'allow' }, opts.details)],
    outbox: [], // NTF-14 for a privileged person on a new device joins here once notify (WI-LL-17) has its outbox
  };
  try {
    await runBatch(db, plan, { budget });
  } catch (e) {
    if (isAppError(e) && e.code === 'CONFLICT_STATE') return refuse(db, action, ref, personId, 'no_access', ctx, budget, opts.details);
    throw e;
  }
  return { ok: true };
}

/** API-164 `login` (§A4.1a step 4): §8.2's batch without the identity-link step, marked `via = 'persona'`. */
export function personaSignIn(db: D1Database, personId: string, persona: string, ctx: SignInContext, budget: Budget): Promise<SignInResult> {
  const details: PersonaSignInAuditDetails = { persona, mode: 'login' };
  return openSession(db, personId, 'auth.persona_sign_in', ctx, budget, { via: 'persona', authTimeAt: null, details });
}

/**
 * Step-up's rotation (§8.4, AZ-15): the old row goes and a new one comes in one batch, with `step_up_at = now`. It
 * keeps the session's creation and its 8-hour end, so stepping up never extends a session. The idle limit follows the
 * grants in force now.
 */
function rotate(
  db: D1Database,
  p: SessionPrincipal,
  action: SignInAction,
  ctx: SignInContext,
  budget: Budget,
  opts: { readonly authTimeAt: IsoInstant | null; readonly details?: AuditDetails },
): Promise<unknown> {
  const params = { p: p.personId, today: istDate(ctx.now), now: ctx.now };
  const insert = prepare(
    db,
    `INSERT INTO session (id_hash, person_id, created_at, last_activity_at, absolute_expires_at, idle_limit_s, privileged,
       step_up_at, auth_time_at, ip_prefix, ua_hash, via)
     SELECT :h, :p, :createdAt, :now, :absolute, CASE WHEN ${PRIVILEGED_SQL} THEN 900 ELSE 1800 END,
            CASE WHEN ${PRIVILEGED_SQL} THEN 1 ELSE 0 END, :now, :authTimeAt, :ipPrefix, :uaHash, :via`,
    {
      ...params,
      h: ctx.sessionIdHash,
      createdAt: p.createdAt,
      absolute: p.absoluteExpiresAt,
      authTimeAt: opts.authTimeAt,
      ipPrefix: ctx.origin.ipPrefix,
      uaHash: ctx.origin.uaHash,
      via: p.via,
    },
  );
  return runBatch(
    db,
    {
      guard: guardExists(db, 'session_gone', 'SELECT 1 FROM session WHERE id_hash = :old', { old: p.sessionIdHash }),
      changes: [prepare(db, 'DELETE FROM session WHERE id_hash = :old', { old: p.sessionIdHash }), insert],
      audit: [event(db, action, { type: 'person', ref: p.personRef }, p.personId, ctx, { decision: 'allow' }, opts.details)],
      outbox: [],
    },
    { budget },
  );
}

/** API-164 `step_up` (§A4.1a): only for a persona session, by the same persona; the caller has checked both. */
export async function personaStepUp(db: D1Database, p: SessionPrincipal, persona: string, ctx: SignInContext, budget: Budget): Promise<void> {
  if (p.via !== 'persona') throw new AppError('INTERNAL', { reason: 'persona_step_up_not_persona' });
  const details: PersonaSignInAuditDetails = { persona, mode: 'step_up' };
  await rotate(db, p, 'auth.persona_sign_in', ctx, budget, { authTimeAt: null, details });
}
