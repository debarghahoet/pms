// The admin's email settings (API-409, API-410; P12): the pause switch (`pilot_setting` `email_paused`), the outbox's counts of the pilot's
// emails by status, and the mode in words (`emailModeOf`, the same function the flush uses). Admins only; anyone else is told the page is
// not there. The outbox table is shared with the full product, so the counts name the pilot's template keys.
import { PILOT_NOTIFY_ENDPOINTS, type PilotNotifySettings } from '@pms/contracts/api';
import { audit, endpoint, notFound, prepare, type WsContext, wsAll, wsFirst, type WsRoute, wsWrite } from '@pms/workspace';
import { emailModeOf, PILOT_TEMPLATES_SQL } from './email.ts';

const adminOnly = (ctx: WsContext): void => {
  if (!ctx.actor.isAdmin) throw notFound('pilot_notify_admin_only');
};

async function settingsOf(ctx: WsContext): Promise<PilotNotifySettings> {
  const paused = await wsFirst<{ value_json: string }>(ctx, `SELECT value_json FROM pilot_setting WHERE key = 'email_paused'`);
  const counts = await wsAll<{ status: string; n: number }>(ctx, `SELECT status, count(*) AS n FROM notification WHERE template_key IN ${PILOT_TEMPLATES_SQL} GROUP BY status`);
  const of = (status: string): number => counts.find((row) => row.status === status)?.n ?? 0;
  return {
    emailPaused: paused?.value_json === 'true',
    outbox: { pending: of('pending'), sent: of('sent'), failed: of('dead'), captured: of('captured'), suppressed: of('suppressed') },
    mode: emailModeOf(ctx.env),
  };
}

export const settingsRoutes: readonly WsRoute[] = [
  // API-409: whether email is paused, how many of the pilot's emails are in each state, and what the site does with email.
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-409'], async (ctx) => {
    adminOnly(ctx);
    return settingsOf(ctx);
  }),

  // API-410: pause or resume all of the pilot's email. Mail queued before a pause is not sent while it lasts (the flush checks it too).
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-410'], async (ctx, { body }) => {
    adminOnly(ctx);
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO pilot_setting (key, value_json, updated_by, created_at, updated_at) VALUES ('email_paused', :value, :me, :at, :at)
           ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at,
                  version = pilot_setting.version + 1`,
          { value: body.emailPaused ? 'true' : 'false', me: ctx.actor.personId, at: ctx.now },
        ),
      ],
      { audit: audit(ctx, { action: 'workspace.setting', resource: 'pilot_setting', ids: ['email_paused'], basis: 'admin', fields: ['email_paused'] }) },
    );
    return settingsOf(ctx);
  }),
];
