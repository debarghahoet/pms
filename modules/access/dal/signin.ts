// Sign-in and step-up batches (08 §8.2, §8.4, §A4.1a; AZ-10 to AZ-15, AZ-26, AZ-27, AZ-102). Callers reach these only
// after the gate has passed (a valid ID token or the persona access code), so nothing is read or written before it
// (AZ-13). A refusal after the gate is audited as its sign-in action with decision 'deny' and a reason code.
import type { PersonaSignInAuditDetails, SignInOutcome } from '@pms/contracts/api';
import { type AuditActor, type AuditDetails, auditInsert } from '@pms/audit';
import { guardExists, prepare, readBatch, runBatch, type SqlParams, type Stmt } from '@pms/platform/db';
import { AppError, isAppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import { log } from '@pms/platform/log';
import type { Budget } from '@pms/platform/quota';
import { addMs, type IsoInstant, istDate, nowUtc } from '@pms/platform/time';
import { BASIS_SQL, eligibleSql, ineligibility, type Ineligible, PRIVILEGED_SQL, SYSTEM_ADMIN_SQL } from '../engine/eligibility.ts';
import type { IdentityClaims } from '../engine/identity.ts';
import { mfaRefusal, stepUpRefusal } from '../engine/oidc.ts';
import type { Persona } from '../engine/personas.ts';
import { ABSOLUTE_MS, idleLimitFor, MAX_SESSIONS, type SessionPrincipal, type SessionVia } from '../engine/session.ts';
import type { RequestOrigin } from './session.ts';

/**
 * Why a sign-in ended without a session, named as SCR-01's outcome pages name it: AZ-11's eligibility, AZ-21's lock,
 * AZ-12's ambiguity ('unmatched'), and a token the sign-in can't accept ('failed', such as AZ-27's second factor).
 */
export type SignInRefusal = Extract<SignInOutcome, 'no_access' | 'pre_joining' | 'suspended' | 'locked' | 'unmatched' | 'failed'>;
export type SignInResult = { readonly ok: true } | { readonly ok: false; readonly outcome: SignInRefusal };
/** The persona sign-in's refusals: eligibility and the lock only, since it has no token and no identity link. */
export type PersonaSignInResult = { readonly ok: true } | { readonly ok: false; readonly outcome: Ineligible | 'locked' };

/** Everything a sign-in or step-up writes besides the person: the new session's hash, the instant and the origin. */
export interface SignInContext {
  readonly sessionIdHash: string;
  readonly now: IsoInstant;
  readonly origin: RequestOrigin;
}

type SignInAction = 'auth.sign_in' | 'auth.step_up' | 'auth.persona_sign_in';
type Row = Record<string, unknown>;

/** A refusal as audited: the outcome shown, the reason code (the outcome unless it says more), and who it concerns. */
interface Refused {
  readonly outcome: SignInRefusal;
  readonly reason?: string;
  /** The actor's ref when the gate showed who signed in; otherwise the event's actor is the system. */
  readonly actorRef: string | null;
  readonly subjectId: string | null;
}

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
  const r = found?.results[0] as Row | undefined;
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
  outcome: { readonly decision: 'allow' } | { readonly decision: 'deny'; readonly reasonCode: string },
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
  r: Refused,
  ctx: SignInContext,
  budget: Budget,
  details?: AuditDetails,
  changes: readonly Stmt[] = [],
): Promise<SignInResult> {
  const actor: AuditActor = r.actorRef === null ? { type: 'system' } : { type: 'person', ref: r.actorRef };
  const audit = event(db, action, actor, r.subjectId, ctx, { decision: 'deny', reasonCode: r.reason ?? r.outcome }, details);
  await runBatch(db, { changes: [...changes], audit: [audit], outbox: [] }, { budget });
  return { ok: false, outcome: r.outcome };
}

/** The identity-link write of a Google sign-in, and what §8.2's guard re-checks for it when the batch runs (AZ-10). */
interface LinkStep {
  readonly stmt: Stmt;
  readonly guardSql: string;
  readonly params: SqlParams;
}

/** §8.2's guard: the person is still eligible with a basis when the batch runs, and the link is as it was read. */
function eligibleGuard(db: D1Database, personId: string, now: IsoInstant, link?: LinkStep) {
  const extra = link === undefined ? '' : ` AND ${link.guardSql}`;
  return guardExists(db, 'sign_in_ineligible', `SELECT 1 FROM person p WHERE p.id = :p AND ${eligibleSql('p')} AND ${BASIS_SQL}${extra}`, {
    ...link?.params,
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

interface OpenOptions {
  readonly via: SessionVia;
  readonly authTimeAt: IsoInstant | null;
  readonly link?: LinkStep;
  /** Writes that belong to this sign-in and commit with it, after the link's. */
  readonly also?: readonly Stmt[];
  /** A Google token's `amr`, for AZ-27; the persona sign-in has none. */
  readonly amr?: readonly string[] | null;
  readonly details?: AuditDetails;
}

/**
 * §8.2's batch for a person the gate has identified: guard → [identity-link write] → INSERT session → evict beyond 5
 * → audit. A guard that fails because the person or their link changed in between is refused as "no access".
 */
async function openSession(db: D1Database, personId: string, action: SignInAction, ctx: SignInContext, budget: Budget, opts: OpenOptions): Promise<SignInResult> {
  const who = await candidate(db, personId, ctx.now, budget);
  const subjectId = who.ref === null ? null : personId;
  if (who.refusal !== null) return refuse(db, action, { outcome: who.refusal, actorRef: who.ref, subjectId }, ctx, budget, opts.details);
  const ref = who.ref as string;
  const mfa = opts.amr === undefined ? null : mfaRefusal(opts.amr, who.privileged);
  if (mfa !== null) return refuse(db, action, { outcome: 'failed', reason: mfa, actorRef: ref, subjectId }, ctx, budget, opts.details);
  const plan = {
    guard: eligibleGuard(db, personId, ctx.now, opts.link),
    changes: [
      ...(opts.link === undefined ? [] : [opts.link.stmt]),
      ...(opts.also ?? []),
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
    if (isAppError(e) && e.code === 'CONFLICT_STATE') return refuse(db, action, { outcome: 'no_access', actorRef: ref, subjectId }, ctx, budget, opts.details);
    throw e;
  }
  return { ok: true };
}

/** The seeded person a persona signs in as, by `person.employee_number` (unique), or null when the seed lacks them. */
async function personByNumber(db: D1Database, employeeNumber: string, budget: Budget): Promise<string | null> {
  const [found] = await readBatch(db, [prepare(db, 'SELECT p.id FROM person p WHERE p.employee_number = :n', { n: employeeNumber })], budget);
  const id = (found?.results[0] as Row | undefined)?.id;
  return typeof id === 'string' ? id : null;
}

/**
 * The person a persona is: the active, unsuspended person with the work email PERSONA_EMAILS maps it to, or, unmapped, the seeded
 * person with its employee number. A persona that exists only through the map is nobody while unmapped.
 */
export async function personaPersonId(
  db: D1Database,
  persona: Pick<Persona, 'employeeNumber' | 'mappedOnly'>,
  email: string | undefined,
  budget: Budget,
): Promise<string | null> {
  if (email === undefined) return persona.mappedOnly === true ? null : personByNumber(db, persona.employeeNumber, budget);
  const [found] = await readBatch(
    db,
    [prepare(db, `SELECT p.id FROM person p WHERE p.work_email = :e AND p.status = 'active' AND p.suspended = 0`, { e: email.toLowerCase() })],
    budget,
  );
  const id = (found?.results[0] as Row | undefined)?.id;
  return typeof id === 'string' ? id : null;
}

/** A person's work email, to find which mapped persona they are, or null. */
export async function workEmailOf(db: D1Database, personId: string, budget: Budget): Promise<string | null> {
  const [found] = await readBatch(db, [prepare(db, 'SELECT p.work_email FROM person p WHERE p.id = :p', { p: personId })], budget);
  const email = (found?.results[0] as Row | undefined)?.work_email;
  return typeof email === 'string' ? email : null;
}

/** A person's employee number, which names their persona (§A4.1a), or null. */
export async function employeeNumberOf(db: D1Database, personId: string, budget: Budget): Promise<string | null> {
  const [found] = await readBatch(db, [prepare(db, 'SELECT p.employee_number FROM person p WHERE p.id = :p', { p: personId })], budget);
  const n = (found?.results[0] as Row | undefined)?.employee_number;
  return typeof n === 'string' ? n : null;
}

/**
 * API-164 `login` (§A4.1a step 4): the persona's person (`personaPersonId`), then §8.2's batch without the identity-link step,
 * marked `via = 'persona'`. A persona the seed lacks is refused as "no access".
 */
export async function personaSignIn(
  db: D1Database,
  persona: Pick<Persona, 'key' | 'employeeNumber' | 'mappedOnly'>,
  ctx: SignInContext,
  budget: Budget,
  email?: string,
): Promise<PersonaSignInResult> {
  const details: PersonaSignInAuditDetails = { persona: persona.key, mode: 'login' };
  const personId = await personaPersonId(db, persona, email, budget);
  const r =
    personId === null
      ? await refuse(db, 'auth.persona_sign_in', { outcome: 'no_access', reason: 'persona_unseeded', actorRef: null, subjectId: null }, ctx, budget, details)
      : await openSession(db, personId, 'auth.persona_sign_in', ctx, budget, { via: 'persona', authTimeAt: null, details });
  if (r.ok) return r;
  const outcome = r.outcome;
  if (outcome === 'unmatched' || outcome === 'failed') throw new AppError('INTERNAL', { reason: `persona_refusal:${outcome}` });
  return { ok: false, outcome };
}

/** An ID token's seconds since the epoch as an instant. */
function instantOf(seconds: number | null): IsoInstant | null {
  return seconds === null ? null : nowUtc(() => seconds * 1000);
}

/** AZ-10's two reads: the link for this `sub` with its person, and the person with this work email with their link. */
const BY_SUB = `SELECT l.person_id, l.state, p.work_email, (SELECT r.ref FROM person_ref r WHERE r.person_id = p.id) AS person_ref
  FROM identity_link l JOIN person p ON p.id = l.person_id WHERE l.google_sub = :sub`;
const BY_EMAIL = `SELECT p.id, l.state AS link_state, l.google_sub FROM person p LEFT JOIN identity_link l ON l.person_id = p.id
 WHERE p.work_email = :email`;

type Binding = { readonly kind: 'bind' | 'touch'; readonly personId: string } | ({ readonly kind: 'refuse' } & Refused);

/** AZ-10 and AZ-12 as §8.2 decides them, for a token whose address is `email` (lower case). */
function decide(bySub: Row | undefined, byEmail: Row | undefined, email: string, hostedDomains: readonly string[]): Binding {
  // Only a company address can sign in (owner, 30 Dec). Google's `hd` is the account's organisation, which need not be
  // the domain of the address, so the address is checked too.
  const offDomain = !hostedDomains.includes(email.slice(email.lastIndexOf('@') + 1));
  const personal = (actorRef: string | null, subjectId: string): Binding => ({ kind: 'refuse', outcome: 'no_access', reason: 'email_domain_not_allowed', actorRef, subjectId });
  if (bySub !== undefined) {
    const personId = String(bySub.person_id);
    const actorRef = isUuid(bySub.person_ref) ? bySub.person_ref : null;
    // Only the account the link names learns why: a disabled link is the kill switch (AZ-20).
    if (bySub.state === 'disabled') return { kind: 'refuse', outcome: 'suspended', reason: 'link_disabled', actorRef, subjectId: personId };
    if (bySub.state !== 'active') return { kind: 'refuse', outcome: 'unmatched', reason: 'link_not_active', actorRef, subjectId: personId };
    if (bySub.work_email !== email) return { kind: 'refuse', outcome: 'unmatched', reason: 'email_mismatch', actorRef, subjectId: personId };
    return offDomain ? personal(actorRef, personId) : { kind: 'touch', personId };
  }
  // No account is ever made from a sign-in (AZ-10); an unknown address sees the page an exited person sees (AZ-11, D51).
  if (byEmail === undefined) return { kind: 'refuse', outcome: 'no_access', reason: 'person_unknown', actorRef: null, subjectId: null };
  const personId = String(byEmail.id);
  if (byEmail.link_state === 'unbound' && byEmail.google_sub === null) return offDomain ? personal(null, personId) : { kind: 'bind', personId };
  // Bound to another account, disabled, awaiting a re-bind, or with no link row: AZ-12 denies. The token's holder
  // isn't known to be that person, so the event names them only as its subject.
  const reason = byEmail.link_state === null ? 'link_missing' : 'identity_ambiguous';
  return { kind: 'refuse', outcome: 'unmatched', reason, actorRef: null, subjectId: personId };
}

function linkStep(db: D1Database, kind: 'bind' | 'touch', personId: string, sub: string, email: string, now: IsoInstant): LinkStep {
  const params = { sub, email };
  if (kind === 'bind') {
    return {
      stmt: prepare(
        db,
        `UPDATE identity_link SET google_sub = :sub, bound_email = :email, state = 'active', bound_at = :now, updated_at = :now,
           version = version + 1 WHERE person_id = :p AND state = 'unbound' AND google_sub IS NULL`,
        { ...params, now, p: personId },
      ),
      guardSql: `p.work_email = :email
        AND EXISTS (SELECT 1 FROM identity_link l WHERE l.person_id = p.id AND l.state = 'unbound' AND l.google_sub IS NULL)
        AND NOT EXISTS (SELECT 1 FROM identity_link l WHERE l.google_sub = :sub)`,
      params,
    };
  }
  return {
    stmt: prepare(
      db,
      `UPDATE identity_link SET updated_at = :now, version = version + 1 WHERE person_id = :p AND state = 'active' AND google_sub = :sub`,
      { sub, now, p: personId },
    ),
    guardSql: `p.work_email = :email
      AND EXISTS (SELECT 1 FROM identity_link l WHERE l.person_id = p.id AND l.state = 'active' AND l.google_sub = :sub)`,
    params,
  };
}

/** AZ-12's refusals of a known person, which HR admins are shown (`pilot_signin_problem`). */
const SHOWN_TO_HR: ReadonlySet<string> = new Set(['email_mismatch', 'link_not_active', 'identity_ambiguous', 'link_missing']);

/** Keeps the latest time per person and reason, and nothing of who tried: only a person who is here has a row. */
function problemStmts(db: D1Database, r: Refused, now: IsoInstant): Stmt[] {
  if (r.subjectId === null || r.reason === undefined || !SHOWN_TO_HR.has(r.reason)) return [];
  return [
    prepare(
      db,
      `INSERT INTO pilot_signin_problem (person_id, reason, last_at) VALUES (:p, :reason, :now)
       ON CONFLICT (person_id, reason) DO UPDATE SET last_at = excluded.last_at`,
      { p: r.subjectId, reason: r.reason, now },
    ),
  ];
}

/** `person.display_name` is 1 to 120 characters. */
const MAX_NAME = 120;

/**
 * A person added by address alone is shown by that address until they sign in: then the account's name replaces it.
 * A name anyone has set is never touched, so this writes at most once per person.
 */
function nameStmt(db: D1Database, personId: string, name: string | null, now: IsoInstant): Stmt[] {
  const clean = name?.trim().slice(0, MAX_NAME).trim() ?? '';
  if (clean === '') return [];
  return [
    prepare(
      db,
      `UPDATE person SET display_name = :name, updated_at = :now, version = version + 1
        WHERE id = :p AND display_name = work_email`,
      { name: clean, now, p: personId },
    ),
  ];
}

/** Whether this isolate has already logged that the invitation step failed: once is enough to see it. */
let invitationFailureLogged = false;

/**
 * The workspace's invitation, marked accepted by the sign-in it led to. Its own statement, after the session's batch
 * has committed: the table belongs to a later migration, and a sign-in must never fail because it isn't there yet.
 */
async function acceptInvitation(db: D1Database, personId: string, now: IsoInstant, budget: Budget): Promise<void> {
  try {
    const accept = prepare(db, 'UPDATE ws_invitation SET accepted_at = :now WHERE person_id = :p AND accepted_at IS NULL', { now, p: personId });
    await runBatch(db, { changes: [accept], audit: [], outbox: [] }, { budget });
  } catch (e) {
    if (invitationFailureLogged) return;
    invitationFailureLogged = true;
    log.failure('auth.invitation_accept_skipped', e);
  }
}

/**
 * API-002 `login` (§8.2): the person this token is (AZ-10, AZ-12), then §8.2's batch with their link bound on a first
 * sign-in or touched on a later one. A privileged person whose `amr` lacks `mfa` is refused (AZ-27); a token with no
 * `amr`, which is what Google sends, is not.
 */
export async function googleSignIn(
  db: D1Database,
  claims: IdentityClaims,
  ctx: SignInContext,
  budget: Budget,
  /** AZ-08's allow-list, lower case: the token's address must be in one of these. */
  hostedDomains: readonly string[],
): Promise<SignInResult> {
  const email = claims.email.toLowerCase();
  const [bySub, byEmail] = await readBatch(db, [prepare(db, BY_SUB, { sub: claims.sub }), prepare(db, BY_EMAIL, { email })], budget);
  const d = decide(bySub?.results[0] as Row | undefined, byEmail?.results[0] as Row | undefined, email, hostedDomains);
  if (d.kind === 'refuse') return refuse(db, 'auth.sign_in', d, ctx, budget, undefined, problemStmts(db, d, ctx.now));
  const result = await openSession(db, d.personId, 'auth.sign_in', ctx, budget, {
    via: 'google',
    authTimeAt: instantOf(claims.authTime),
    link: linkStep(db, d.kind, d.personId, claims.sub, email, ctx.now),
    // Signing in settles what was refused before.
    also: [...nameStmt(db, d.personId, claims.name, ctx.now), prepare(db, 'DELETE FROM pilot_signin_problem WHERE person_id = :p', { p: d.personId })],
    amr: claims.amr,
  });
  if (result.ok) await acceptInvitation(db, d.personId, ctx.now, budget);
  return result;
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

const LINK_OF = `SELECT l.state, l.google_sub, p.work_email FROM person p LEFT JOIN identity_link l ON l.person_id = p.id WHERE p.id = :p`;

/**
 * API-002 `step_up` (§8.4; AZ-26, AZ-27): the token is the session person's own bound account, issued within 2
 * minutes, from a Google session no older than a privileged person's 12 hours, and with `mfa` when Google returns
 * `amr`. Then the session rotates with `step_up_at = now`. A refusal leaves the session as it was.
 */
export async function googleStepUp(db: D1Database, p: SessionPrincipal, claims: IdentityClaims, ctx: SignInContext, budget: Budget): Promise<SignInResult> {
  const no = (outcome: SignInRefusal, reason: string) => refuse(db, 'auth.step_up', { outcome, reason, actorRef: p.personRef, subjectId: p.personId }, ctx, budget);
  if (p.via !== 'google') return no('failed', 'step_up_not_google');
  const [found] = await readBatch(db, [prepare(db, LINK_OF, { p: p.personId })], budget);
  const link = found?.results[0] as Row | undefined;
  if (link?.state !== 'active' || link.google_sub !== claims.sub) return no('unmatched', 'step_up_other_account');
  if (link.work_email !== claims.email.toLowerCase()) return no('unmatched', 'email_mismatch');
  const stale = stepUpRefusal(claims, ctx.now, p.privileged);
  if (stale !== null) return no('failed', stale);
  await rotate(db, p, 'auth.step_up', ctx, budget, { authTimeAt: instantOf(claims.authTime) });
  return { ok: true };
}
