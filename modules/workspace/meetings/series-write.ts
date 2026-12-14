// The statements behind completing, cancelling and moving a meeting that may repeat. A series keeps one scheduled
// meeting at a time. Whatever ends or moves one meeting of it makes sure the next waits, from the rhythm (./series.ts),
// and moves the unfinished items on: a copy per item, sealed afresh (a sealed value belongs to its row), pointing back
// at the one it continues. Every insert here is conditional on the meeting's own update having happened in the same
// batch (its activity line is there: `loggedWhen`), so a request that lost a race to another changes nothing.
import { WS_MEETING_LIMITS } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import type { IsoDate } from '@pms/platform/time';
import { open, prepare, seal, type Stmt, type WsContext, type WsWhen, wsAll } from '../core/index.ts';
import { ITEM_COLUMNS, type ItemRow, itemAt, type MeetingRow, mapAll } from './model.ts';

/**
 * The condition for a statement that rides on a change to a meeting: the change's activity line `activityId` was made in
 * this batch. The line is made only if the meeting's own UPDATE matched a row (`activity(..., CHANGED)`, placed straight
 * after it), so a request that lost a race to another, even one at the same instant, records and carries nothing.
 */
export function loggedWhen(activityId: string): WsWhen {
  return { sql: 'EXISTS (SELECT 1 FROM ws_activity lg WHERE lg.id = :lgActivity)', params: { lgActivity: activityId } };
}

/** The meeting that follows `row` in its series, as a statement for the batch; `on` is its date. */
export function nextMeetingStmt(ctx: WsContext, row: MeetingRow, id: string, on: IsoDate, when: WsWhen): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO ws_meeting (id, organizer_person_id, participant_person_id, scheduled_on, start_time, cadence, series_id, state, completed_at, created_at, updated_at)
     SELECT :id, :organizer, :participant, :on, :time, :cadence, :series, 'scheduled', NULL, :at, :at WHERE ${when.sql}`,
    {
      id,
      organizer: row.organizer_person_id,
      participant: row.participant_person_id,
      on,
      time: row.start_time,
      cadence: row.cadence,
      series: row.series_id,
      at: ctx.now,
      ...when.params,
    },
  );
}

/**
 * Other meetings of the series still scheduled on this meeting's day or after it, soonest first: what "this and all
 * following" changes, and where the series goes on. One still scheduled on an earlier day (nobody completed it) is
 * behind this one: it is never moved, cancelled or carried to from here.
 */
export async function otherScheduled(ctx: WsContext, row: MeetingRow): Promise<{ id: string; scheduled_on: IsoDate; start_time: string | null }[]> {
  if (row.series_id === null) return [];
  return wsAll(
    ctx,
    `SELECT id, scheduled_on, start_time FROM ws_meeting WHERE series_id = :series AND state = 'scheduled' AND id <> :id AND scheduled_on >= :on
      ORDER BY scheduled_on, id LIMIT 60`,
    { series: row.series_id, id: row.id, on: row.scheduled_on },
  );
}

/** How many more items of each kind a meeting takes (WS_MEETING_LIMITS.itemsPerKind each); a meeting not made yet takes the full number. */
export async function roomIn(ctx: WsContext, meetingId: string | null): Promise<Room> {
  const full = WS_MEETING_LIMITS.itemsPerKind;
  if (meetingId === null) return { talking_point: full, action_item: full };
  const counts = await wsAll<{ kind: ItemRow['kind']; n: number }>(ctx, 'SELECT kind, COUNT(*) AS n FROM ws_meeting_item WHERE meeting_id = :id GROUP BY kind', { id: meetingId });
  const used = (kind: ItemRow['kind']) => Number(counts.find((row) => row.kind === kind)?.n ?? 0);
  return { talking_point: Math.max(0, full - used('talking_point')), action_item: Math.max(0, full - used('action_item')) };
}

export type Room = Record<ItemRow['kind'], number>;

/** The meeting's items still open and not yet moved on, in the order they stand. */
export function openItemsOf(ctx: WsContext, meetingId: string): Promise<ItemRow[]> {
  return wsAll<ItemRow>(
    ctx,
    `SELECT ${ITEM_COLUMNS} FROM ws_meeting_item i
      WHERE i.meeting_id = :id AND i.done = 0 AND NOT EXISTS (SELECT 1 FROM ws_meeting_item c WHERE c.carried_from_item_id = i.id)
      ORDER BY i.kind, i.ordinal, i.created_at, i.id`,
    { id: meetingId },
  );
}

/**
 * Statements that copy `items` of `from` to the end of `toMeetingId`'s agenda and action items. Needs the content keys.
 * The copies carry the author, owner and due date; the originals stay as they were, marked as moved on by the copy.
 * Only as many of each kind move as the target has `room` for, in the order they stand, so no meeting ever holds more
 * than the limit; the rest stay open where they were, still in the action items list.
 */
export async function carryStmts(
  ctx: WsContext,
  from: MeetingRow,
  toMeetingId: string,
  candidates: readonly ItemRow[],
  when: WsWhen,
  room: Room,
): Promise<{ stmts: Stmt[]; talkingPoints: number; actionItems: number }> {
  const left = { ...room };
  const items = candidates.filter((item) => {
    if (left[item.kind] <= 0) return false;
    left[item.kind] -= 1;
    return true;
  });
  const texts = await mapAll(items, (item) => open(ctx, item.text_ct, itemAt(item.id)));
  const copies = items.map((item, index) => ({ item, id: uuid(), text: texts[index] ?? '' }));
  const sealed = await mapAll(copies, (copy) => seal(ctx, copy.text, itemAt(copy.id)));
  const stmts = copies.map(({ item, id }, index) =>
    prepare(
      ctx.db,
      `INSERT INTO ws_meeting_item (id, meeting_id, kind, text_ct, author_person_id, owner_person_id, due_on, done, ordinal, carried_from_item_id, created_at, updated_at)
       SELECT :id, :meeting, :kind, :text, :author, :owner, :due, 0,
              COALESCE((SELECT MAX(x.ordinal) FROM ws_meeting_item x WHERE x.meeting_id = :meeting AND x.kind = :kind), -1) + 1,
              :from, :at, :at WHERE ${when.sql}`,
      {
        id,
        meeting: toMeetingId,
        kind: item.kind,
        text: sealed[index] ?? '',
        author: item.author_person_id,
        owner: item.owner_person_id,
        due: item.due_on,
        from: item.id,
        at: ctx.now,
        ...when.params,
      },
    ),
  );
  return {
    stmts,
    talkingPoints: items.filter((item) => item.kind === 'talking_point').length,
    actionItems: items.filter((item) => item.kind === 'action_item').length,
  };
}
