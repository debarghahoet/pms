// Sessions in D1 (08 §8.3, §8.5; AZ-11, AZ-13 to AZ-15, AZ-18, AZ-19). The per-request load is one query; an
// ended session is deleted before the 401; last activity is written at most every 5 minutes, inline, because a
// request has no waitUntil it can rely on in every caller.
import { type AuditContext, auditInsert } from '@pms/audit';
import { prepare, readBatch, runBatch, type Stmt } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import type { Budget } from '@pms/platform/quota';
import { type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { checkSession, principalOf, type SessionPrincipal, sessionRow } from '../engine/session.ts';

/** §8.3's query, with the person's ref (the audit actor, AZ-105) and how the session signed in (§A4.1a). */
const LOAD = `SELECT s.person_id, s.created_at, s.last_activity_at, s.absolute_expires_at, s.idle_limit_s, s.privileged,
       s.step_up_at, s.via, p.status, p.suspended, p.joined_on, p.exited_on,
       (SELECT r.ref FROM person_ref r WHERE r.person_id = s.person_id) AS person_ref,
       (SELECT json_group_array(json_object('role', g.role, 'scopeKind', g.scope_kind, 'scope', json(g.scope_json),
                                            'validTo', g.valid_to))
          FROM role_grant g WHERE g.person_id = s.person_id AND g.state = 'active'
           AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today)) AS roles,
       (SELECT m.mode FROM access_mode m WHERE m.id = 1) AS mode
  FROM session s JOIN person p ON p.id = s.person_id
 WHERE s.id_hash = :h`;

function deleteSession(db: D1Database, idHash: string): Stmt {
  return prepare(db, 'DELETE FROM session WHERE id_hash = :h', { h: idHash });
}

/**
 * The principal behind a session hash, after §8.3's checks. No row is 401 UNAUTHENTICATED; an expired, idle or
 * ineligible session is deleted and answers 401 SESSION_ENDED.
 */
export async function loadPrincipal(db: D1Database, idHash: string, now: IsoInstant, budget: Budget): Promise<SessionPrincipal> {
  const [found] = await readBatch(db, [prepare(db, LOAD, { h: idHash, today: istDate(now) })], budget);
  const raw = found?.results[0];
  if (raw === undefined) throw new AppError('UNAUTHENTICATED', { reason: 'session_unknown' });
  const row = sessionRow(raw);
  const check = checkSession(row, now);
  if (!check.ok) {
    await runBatch(db, { changes: [deleteSession(db, idHash)], audit: [], outbox: [] }, { budget });
    throw new AppError('SESSION_ENDED', { reason: `session_${check.reason}` });
  }
  if (check.touch) {
    const touch = prepare(db, 'UPDATE session SET last_activity_at = :now WHERE id_hash = :h', { now, h: idHash });
    await runBatch(db, { changes: [touch], audit: [], outbox: [] }, { budget });
  }
  return principalOf(row, idHash, now, check.touch);
}

/** Where the request came from, for the audit event: the request id, the address prefix and the user-agent hash. */
export type RequestOrigin = Required<Pick<AuditContext, 'requestId' | 'ipPrefix' | 'uaHash'>>;

/** API-003 (§8.5): the session row goes, with its audit event, in one batch. */
export async function signOut(db: D1Database, p: SessionPrincipal, origin: RequestOrigin, now: IsoInstant, budget: Budget): Promise<void> {
  const event = auditInsert(
    db,
    {
      at: now,
      actor: { type: 'person', ref: p.personRef },
      context: { ...origin, sessionIdHash: p.sessionIdHash },
      action: 'auth.sign_out',
      resource: { type: 'session', ids: [] },
      subjectPersonId: p.personId,
    },
    { kind: 'none' },
  );
  await runBatch(db, { changes: [deleteSession(db, p.sessionIdHash)], audit: [event], outbox: [] }, { budget });
}

/**
 * Every session of one person, for the caller's batch: revoke sessions (API-078), the kill switch (§8.6), notice
 * (API-132, AZ-19: a session can't be rotated from another person's request, so it ends and the next sign-in
 * carries the notice's restrictions) and a people load's exit (§A4.1).
 */
export function endSessionsStmt(db: D1Database, personId: string): Stmt {
  return prepare(db, 'DELETE FROM session WHERE person_id = :p', { p: personId });
}

/**
 * JOB-17 (AZ-18): the sessions of everyone whose exit date has passed in IST, or who is marked exited. The per-request
 * check already refuses them from 23:59:59 IST on the exit date; this removes the rows the next day.
 */
export function exitedSessionsStmt(db: D1Database, today: IsoDate): Stmt {
  return prepare(
    db,
    `DELETE FROM session WHERE EXISTS (SELECT 1 FROM person p WHERE p.id = session.person_id
       AND (p.status = 'exited' OR p.exited_on < :today))`,
    { today },
  );
}
