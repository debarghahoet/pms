// API-005's Session (08 §7.3; contracts' Session): the principal plus one read batch for what the shell needs at
// load, the policy's capability facts included (WI-LL-09). The delegation, hot-fix, guide and pause banners belong to
// the modules that own them, so this build sends them empty.
import type { Session } from '@pms/contracts/api';
import { capabilitiesFor, capabilityFacts, capabilityQuery } from '@pms/policy';
import { prepare, readBatch } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import type { Budget } from '@pms/platform/quota';
import { type IsoInstant, isIsoInstant, istDate } from '@pms/platform/time';
import type { SessionPrincipal } from '../engine/session.ts';

const VIEW = `SELECT p.display_name, p.pms_employee_id,
       (SELECT f.first_run_seen_at FROM person_pref f WHERE f.person_id = p.id) AS first_run_seen_at,
       (SELECT f.guide_seen_json FROM person_pref f WHERE f.person_id = p.id) AS guide_seen_json,
       (SELECT json_object('from', m.notice_from, 'to', m.notice_to, 'code', m.notice_code) FROM maintenance_mode m
         WHERE m.id = 1 AND m.notice_from IS NOT NULL AND m.notice_to IS NOT NULL AND m.notice_code IS NOT NULL
           AND m.notice_to > :now) AS notice,
       EXISTS (SELECT 1 FROM role_grant g WHERE g.person_id = p.id AND g.state = 'suspended'
                AND (g.valid_to IS NULL OR g.valid_to >= :today)) AS roles_suspended
  FROM person p WHERE p.id = :p`;

const KEY = /^[a-z][a-z0-9_]{1,59}$/;

/** `person_pref.guide_seen_json`: programme id → guide version. Entries of any other shape are dropped. */
function guideSeen(json: unknown): Record<string, number> {
  if (typeof json !== 'string') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  const out: Record<string, number> = {};
  for (const [id, seq] of Object.entries(parsed)) if (isUuid(id) && Number.isInteger(seq) && (seq as number) >= 1) out[id] = seq as number;
  return out;
}

/** The planned maintenance notice, only when it is whole: a template key and two instants. */
function notice(json: unknown): Session['notice'] {
  if (typeof json !== 'string') return null;
  const n = JSON.parse(json) as { from?: unknown; to?: unknown; code?: unknown };
  const { from, to, code } = n;
  if (typeof from !== 'string' || typeof to !== 'string' || typeof code !== 'string') return null;
  if (!isIsoInstant(from) || !isIsoInstant(to) || !KEY.test(code)) return null;
  return { from, to, code };
}

/** One entry per role, ending at the latest of its grants' end dates; a grant with no end wins (09 §3.1). */
function rolesHeld(p: SessionPrincipal): Session['roles'] {
  const ends = new Map<string, string | null>();
  for (const r of p.roles) {
    const seen = ends.get(r.role);
    if (seen === undefined) ends.set(r.role, r.validTo);
    else if (seen !== null) ends.set(r.role, r.validTo === null || r.validTo > seen ? r.validTo : seen);
  }
  return [...ends].map(([role, validTo]) => ({ role: role as Session['roles'][number]['role'], validTo }));
}

/**
 * The older check-in work (My tasks, API-007) is not offered while an admin views as someone: its content rules predate
 * view-as, so it is off in the navigation here and its routes answer NOT_FOUND (apps/pms-web/src/http.ts).
 */
const OFF_WHILE_VIEWING: ReadonlySet<Session['capabilities'][number]> = new Set(['tasks.checkins']);

/** API-005 for a signed-in principal. */
export async function sessionView(db: D1Database, p: SessionPrincipal, now: IsoInstant, budget: Budget): Promise<Session> {
  const caps = capabilityQuery(p.personId, now);
  const [found, facts] = await readBatch(
    db,
    [prepare(db, VIEW, { p: p.personId, now, today: istDate(now) }), prepare(db, caps.sql, caps.params)],
    budget,
  );
  const r = found?.results[0] as Record<string, unknown> | undefined;
  if (r === undefined || typeof r.display_name !== 'string') throw new AppError('INTERNAL', { reason: 'session_view_missing' });
  return {
    person: { id: p.personId, displayName: r.display_name, status: p.status, ...(typeof r.pms_employee_id === 'string' ? { pmsEmployeeId: r.pms_employee_id } : {}) },
    via: p.via,
    roles: rolesHeld(p),
    prefs: { firstRunSeen: typeof r.first_run_seen_at === 'string', guideSeen: guideSeen(r.guide_seen_json) },
    mode: p.mode,
    // Who is really signed in, for the shell's banner: null for everyone not viewing as someone.
    viewingAs: p.viewAs === undefined ? null : { displayName: p.viewAs.adminDisplayName, startedAt: p.viewAs.startedAt, expiresAt: p.viewAs.expiresAt },
    notice: notice(r.notice),
    stepUpUntil: p.stepUpUntil ?? null,
    idleLimitSeconds: p.idleLimitSeconds,
    absoluteExpiresAt: p.absoluteExpiresAt,
    capabilities: capabilitiesFor(p, capabilityFacts(facts?.results[0])).filter((c) => p.viewAs === undefined || !OFF_WHILE_VIEWING.has(c)),
    banners: {
      actingFor: [],
      // AZ-19: on notice, a granted role is suspended; the banner says so to its holder.
      rolesPaused: p.status === 'on_notice' && r.roles_suspended === 1,
      hotfixes: [],
      guidesUpdated: [],
      pause: null,
    },
  };
}
