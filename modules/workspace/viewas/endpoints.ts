// API-347 and API-348 (packages/contracts/api/ws-viewas.ts): an admin views the app as another person, read-only.
//
// How it works: API-347 writes one `ws_view_as` row keyed by the admin's own session. From the next request on, the
// session step (modules/access, loadPrincipal) makes the request's principal the viewed person, so `ctx.actor` is
// them everywhere, and the session step refuses every write but API-348 and sign-out (apps/pms-web/src/http.ts). So
// these two handlers are the only code that knows about viewing: nothing else in the workspace does.
//
// The audit events name the admin as the actor and the viewed person as the subject. The reason is kept in the row
// (plain text, 5 to 300 characters), not in the event: details hold field names, never free text (AZ-103).
import { ineligibility } from '@pms/access';
import { auditInsert } from '@pms/audit';
import { WS_VIEW_AS_MINUTES, WS_VIEWAS_ENDPOINTS } from '@pms/contracts/api';
import { addMs, istDate } from '@pms/platform/time';
import { CHANGED, endpoint, forbidden, invalid, isViewOnly, prepare, wsFirst, wsWrite, type WsContext, type WsRoute, type WsWhen } from '../core/index.ts';

/** The viewing's resource in the audit trail: the session's row, which holds the reason. */
const RESOURCE = 'ws_view_as';

interface TargetRow {
  readonly display_name: string;
  readonly status: string;
  readonly suspended: number;
  readonly joined_on: string | null;
  readonly exited_on: string | null;
}

/** An audit event of this module: `actorRef` is the admin's, never the viewed person's. */
function event(ctx: WsContext, action: 'admin.view_as_start' | 'admin.view_as_stop', actorRef: string | null, hash: string, subjectPersonId: string, when?: WsWhen) {
  return auditInsert(
    ctx.db,
    {
      at: ctx.now,
      actor: actorRef === null ? { type: 'system' } : { type: 'person', ref: actorRef },
      context: ctx.request,
      action,
      resource: { type: RESOURCE, ids: [hash] },
      subjectPersonId,
      basis: 'hr_admin',
    },
    { kind: 'none' },
    when,
  );
}

export const viewAsEndpoints: readonly WsRoute[] = [
  endpoint(WS_VIEWAS_ENDPOINTS['API-347'], async (ctx, { body }) => {
    // Already viewing as someone: the actor is that person, never an admin who may start another viewing.
    if (isViewOnly(ctx)) throw forbidden('view_as_nested');
    if (!ctx.actor.isAdmin) throw forbidden('view_as_not_admin');
    const hash = ctx.request.sessionIdHash;
    if (hash === undefined) throw forbidden('view_as_no_session');
    if (body.personId === ctx.actor.personId) throw invalid(['personId'], 'view_as_self');
    const target = await wsFirst<TargetRow>(
      ctx,
      'SELECT p.display_name, p.status, p.suspended, p.joined_on, p.exited_on FROM person p WHERE p.id = :id',
      { id: body.personId },
    );
    // Only someone who may hold a session today can be viewed: the same rule that lets them sign in (AZ-11), so the
    // session step never has to turn a viewing down for them a moment later.
    const eligible =
      target !== null &&
      ineligibility({ status: target.status, suspended: target.suspended === 1, joinedOn: target.joined_on, exitedOn: target.exited_on }, istDate(ctx.now)) === null;
    if (!eligible) throw invalid(['personId'], 'view_as_target_not_active');
    const expiresAt = addMs(ctx.now, WS_VIEW_AS_MINUTES * 60_000);
    await wsWrite(
      ctx,
      [
        // One row per session: a later start in the same session replaces the earlier row, which stays in the audit trail.
        prepare(
          ctx.db,
          `INSERT INTO ws_view_as (session_id_hash, admin_person_id, target_person_id, reason, started_at, expires_at, ended_at)
           VALUES (:h, :admin, :target, :reason, :at, :until, NULL)
           ON CONFLICT (session_id_hash) DO UPDATE SET admin_person_id = excluded.admin_person_id,
             target_person_id = excluded.target_person_id, reason = excluded.reason, started_at = excluded.started_at,
             expires_at = excluded.expires_at, ended_at = NULL`,
          { h: hash, admin: ctx.actor.personId, target: body.personId, reason: body.reason, at: ctx.now, until: expiresAt },
        ),
      ],
      { audit: [event(ctx, 'admin.view_as_start', ctx.actor.personRef, hash, body.personId)] },
    );
    return { person: { id: body.personId, displayName: target.display_name }, startedAt: ctx.now, expiresAt };
  }),

  endpoint(WS_VIEWAS_ENDPOINTS['API-348'], async (ctx) => {
    const hash = ctx.request.sessionIdHash;
    // Not viewing (never started, already stopped, or expired and the admin is themselves again): nothing to end.
    if (ctx.viewAs === undefined || hash === undefined) return { stopped: false };
    await wsWrite(
      ctx,
      [prepare(ctx.db, 'UPDATE ws_view_as SET ended_at = :at WHERE session_id_hash = :h AND ended_at IS NULL', { at: ctx.now, h: hash })],
      // The actor is the admin, though `ctx.actor` is the person they are viewing.
      // a viewing another request has just ended is not ended twice: its event is made only if the UPDATE matched
      { audit: [event(ctx, 'admin.view_as_stop', ctx.viewAs.adminPersonRef, hash, ctx.actor.personId, CHANGED)] },
    );
    return { stopped: true };
  }),
];
