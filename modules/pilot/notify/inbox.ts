// The inbox (API-405 to API-408; P12): the signed-in person's own items, newest first. Reads never write: nothing here settles an item (the
// write paths and the scheduled run do), and an item shows as done when `done_at` is set or it is a reminder past its deadline (`isDone`,
// `NOT_DONE_SQL` in notify.ts). Reading an item or all of them sets only `read_at`, and only on the viewer's own rows.
import {
  PILOT_NOTIFICATION_KINDS,
  PILOT_NOTIFICATIONS_MAX,
  PILOT_NOTIFY_ENDPOINTS,
  PilotNotificationParams,
  type PilotNotification,
  type PilotNotificationKind,
} from '@pms/contracts/api';
import { endpoint, notFound, prepare, wsAll, wsFirst, type WsContext, type WsRoute, wsWrite } from '@pms/workspace';
import { isDone, NOT_DONE_SQL } from './notify.ts';

interface Row {
  id: string;
  kind: PilotNotificationKind;
  created_at: string;
  read_at: string | null;
  done_at: string | null;
  due_on: string | null;
  params_json: string;
}

const COLUMNS = 'id, kind, created_at, read_at, done_at, due_on, params_json';

/** One stored item as the inbox shows it: the kind's link, and the numbers it kept (never text). */
function present(row: Row, today: string): PilotNotification {
  const params = PilotNotificationParams.parse(JSON.parse(row.params_json));
  return {
    id: row.id,
    kind: row.kind,
    createdAt: row.created_at as PilotNotification['createdAt'],
    readAt: row.read_at as PilotNotification['readAt'],
    doneAt: row.done_at as PilotNotification['doneAt'],
    done: isDone({ kind: row.kind, doneAt: row.done_at, dueOn: row.due_on }, today),
    dueOn: row.due_on as PilotNotification['dueOn'],
    href: PILOT_NOTIFICATION_KINDS[row.kind].href,
    count: params.count ?? 0,
    periodId: params.periodId ?? null,
    month: params.month ?? null,
  };
}

/** The bell's number: the viewer's items not read and not done. */
async function unreadOf(ctx: WsContext): Promise<number> {
  const row = await wsFirst<{ n: number }>(
    ctx,
    `SELECT COUNT(*) AS n FROM pilot_notification WHERE person_id = :me AND read_at IS NULL AND ${NOT_DONE_SQL}`,
    { me: ctx.actor.personId, today: ctx.today },
  );
  return row?.n ?? 0;
}

export const inboxRoutes: readonly WsRoute[] = [
  // API-405: my items, newest first (the unread ones by default), and how many are unread.
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-405'], async (ctx, { query }) => {
    const unreadOnly = (query.show ?? 'unread') === 'unread';
    const rows = await wsAll<Row>(
      ctx,
      `SELECT ${COLUMNS} FROM pilot_notification
        WHERE person_id = :me ${unreadOnly ? `AND read_at IS NULL AND ${NOT_DONE_SQL}` : ''}
        ORDER BY created_at DESC, id DESC LIMIT ${PILOT_NOTIFICATIONS_MAX}`,
      { me: ctx.actor.personId, ...(unreadOnly ? { today: ctx.today } : {}) },
    );
    return { items: rows.map((row) => present(row, ctx.today)), unread: await unreadOf(ctx) };
  }),

  // API-406: the bell's count.
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-406'], async (ctx) => ({ unread: await unreadOf(ctx) })),

  // API-407: marks one of my items read. Another person's item, or none, is NOT_FOUND. Reading it again changes nothing.
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-407'], async (ctx, { params }) => {
    const mine = await wsFirst<{ id: string }>(ctx, 'SELECT id FROM pilot_notification WHERE id = :id AND person_id = :me', { id: params.id, me: ctx.actor.personId });
    if (mine === null) throw notFound('pilot_notification_unknown');
    await wsWrite(ctx, [
      prepare(
        ctx.db,
        `UPDATE pilot_notification SET read_at = :at, updated_at = :at, version = version + 1 WHERE id = :id AND person_id = :me AND read_at IS NULL`,
        { at: ctx.now, id: params.id, me: ctx.actor.personId },
      ),
    ]);
    return { unread: await unreadOf(ctx) };
  }),

  // API-408: marks all of my unread items read.
  endpoint(PILOT_NOTIFY_ENDPOINTS['API-408'], async (ctx) => {
    await wsWrite(ctx, [
      prepare(ctx.db, `UPDATE pilot_notification SET read_at = :at, updated_at = :at, version = version + 1 WHERE person_id = :me AND read_at IS NULL`, {
        at: ctx.now,
        me: ctx.actor.personId,
      }),
    ]);
    return { unread: await unreadOf(ctx) };
  }),
];
