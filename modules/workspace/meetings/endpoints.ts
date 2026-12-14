// The meetings module's endpoints (API-240 to API-251; contract packages/contracts/api/ws-meetings.ts). One-on-ones
// between two people: only those two read or write what is in a meeting. An administrator is shown that a meeting
// exists (who, when, which state), never what is in it; anyone else has no basis to know of it, so it is not found.
// Private notes are their author's alone: they are not in any other person's answer, and not in an administrator's
// while viewing as the author. Text is sealed (talking points, action items, notes); no list here shows any, except the
// action items list, which says so.
import { type WsMeetingNote, type WsMeetingRef, type WsMeetingSummary, WS_MEETINGS_ENDPOINTS as C, WS_MEETING_LIMITS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { addDays, daysBetween, type IsoDate } from '@pms/platform/time';
import {
  activity,
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  invalid,
  isActivePerson,
  isViewOnly,
  lineMade,
  notFound,
  open,
  peopleByIds,
  peopleStmt,
  prepare,
  seal,
  toPerson,
  wsAll,
  wsFirst,
  wsRead,
  wsWrite,
  type WsContext,
  type WsRoute,
  type WsWhen,
} from '../core/index.ts';
import {
  countsOf,
  ITEM_COLUMNS,
  type ItemRow,
  itemAt,
  loadForWrite,
  loadMeeting,
  MEETING_LIST_COLUMNS,
  type MeetingRow,
  neighbourStmt,
  noteAt,
  type NoteRow,
  openItems,
  openNotes,
  type RefRow,
  toItem,
  toRef,
  toSummary,
} from './model.ts';
import { nextOccurrence } from './series.ts';
import { carryStmts, nextMeetingStmt, openItemsOf, otherScheduled, roomIn } from './series-write.ts';

type Cadence = Exclude<MeetingRow['cadence'], 'none'>;

const repeats = (row: MeetingRow): row is MeetingRow & { cadence: Cadence; series_id: string } => row.cadence !== 'none' && row.series_id !== null;
const later = (a: IsoDate, b: IsoDate): IsoDate => (a > b ? a : b);

/** The audit event of a write to one meeting. `fields` names what changed, never its text. */
const meetingAudit = (ctx: WsContext, ids: readonly string[], fields: readonly string[], resource = 'ws_meeting', when?: WsWhen) =>
  audit(ctx, { action: 'meeting.write', resource, ids, basis: 'self', fields }, when);

/** A meeting named for the answer. */
const refOf = (id: string, scheduledOn: string, state: WsMeetingRef['state']): WsMeetingRef => ({ id, scheduledOn, state });

/** The summary of a meeting the signed-in person has just written, from the row and the two people. */
async function summaryOf(ctx: WsContext, row: MeetingRow): Promise<WsMeetingSummary> {
  const people = await peopleByIds(ctx, [row.organizer_person_id, row.participant_person_id]);
  return toSummary(ctx, row, people, { talkingPoints: 0, actionItems: 0 });
}

// A meeting's date must not be in the past: a meeting is scheduled, and then completed once it has been held.
const futureOnly = (ctx: WsContext, on: string): IsoDate => {
  if (on < ctx.today) throw invalid(['scheduledOn']);
  return on as IsoDate;
};

export const meetingsEndpoints: readonly WsRoute[] = [
  // API-240: the signed-in person's meetings, with the figures that open the page. An administrator may ask for everyone's.
  endpoint(C['API-240'], async (ctx, { query }) => {
    const everyone = query.scope === 'everyone';
    if (everyone && !ctx.actor.isAdmin) throw forbidden('meeting_scope_admin');
    const me = ctx.actor.personId;
    const MINE = '(m.organizer_person_id = :me OR m.participant_person_id = :me)';
    // Upcoming is what is still ahead: scheduled and not yet past. A meeting whose day has gone by and was never marked held did not happen, so it is
    // Past (the app says "Not held"), beside the completed and the cancelled; it is never the next one, and never counted as upcoming.
    const [state, order] =
      query.view === 'upcoming'
        ? [`m.state = 'scheduled' AND m.scheduled_on >= :today`, `m.scheduled_on, COALESCE(m.start_time, '99:99'), m.id`]
        : [`(m.state IN ('completed', 'cancelled') OR (m.state = 'scheduled' AND m.scheduled_on < :today))`, `m.scheduled_on DESC, COALESCE(m.start_time, '') DESC, m.id`];
    const carried = `NOT EXISTS (SELECT 1 FROM ws_meeting_item c WHERE c.carried_from_item_id = i.id)`;
    const mine = (extra: string) => `SELECT COUNT(*) FROM ws_meeting m WHERE ${MINE} AND ${extra}`;
    const [rows, nextRows, figureRows] = await wsRead(ctx, [
      prepare(
        ctx.db,
        `SELECT ${MEETING_LIST_COLUMNS} FROM ws_meeting m WHERE ${state}${everyone ? '' : ` AND ${MINE}`} ORDER BY ${order} LIMIT ${WS_MEETING_LIMITS.listRows + 1}`,
        everyone ? { today: ctx.today } : { me, today: ctx.today },
      ),
      prepare(
        ctx.db,
        `SELECT ${MEETING_LIST_COLUMNS} FROM ws_meeting m WHERE ${MINE} AND m.state = 'scheduled' AND m.scheduled_on >= :today
          ORDER BY m.scheduled_on, COALESCE(m.start_time, '99:99'), m.id LIMIT 1`,
        { me, today: ctx.today },
      ),
      prepare(
        ctx.db,
        `SELECT (${mine(`m.state = 'scheduled' AND m.scheduled_on >= :today`)}) AS upcoming,
                (${mine(`m.state = 'completed' AND m.scheduled_on BETWEEN :from30 AND :today`)}) AS last30,
                (${mine(`m.state = 'completed' AND m.scheduled_on BETWEEN :from60 AND :to30`)}) AS previous30,
                (SELECT COUNT(*) FROM ws_meeting_item i WHERE i.kind = 'action_item' AND i.done = 0 AND i.owner_person_id = :me AND ${carried}) AS open_actions,
                (SELECT COUNT(*) FROM ws_meeting_item i WHERE i.kind = 'action_item' AND i.done = 0 AND i.owner_person_id = :me AND i.due_on < :today AND ${carried}) AS overdue`,
        { me, today: ctx.today, from30: addDays(ctx.today, -29), from60: addDays(ctx.today, -59), to30: addDays(ctx.today, -30) },
      ),
    ]);
    const listed = (rows ?? []) as unknown as (MeetingRow & { open_points: number; open_actions: number })[];
    const next = (nextRows?.[0] ?? null) as unknown as (MeetingRow & { open_points: number; open_actions: number }) | null;
    const shown = listed.slice(0, WS_MEETING_LIMITS.listRows);
    const people = await peopleByIds(ctx, [...shown, ...(next === null ? [] : [next])].flatMap((row) => [row.organizer_person_id, row.participant_person_id]));
    const figures = (figureRows?.[0] ?? {}) as Record<string, number>;
    return {
      items: shown.map((row) => toSummary(ctx, row, people, countsOf(row as never))),
      hasMore: listed.length > WS_MEETING_LIMITS.listRows,
      figures: {
        next: next === null ? null : toSummary(ctx, next, people, countsOf(next as never)),
        upcoming: Number(figures.upcoming ?? 0),
        openActionItems: Number(figures.open_actions ?? 0),
        overdueActionItems: Number(figures.overdue ?? 0),
        completedLast30: Number(figures.last30 ?? 0),
        completedPrevious30: Number(figures.previous30 ?? 0),
      },
    };
  }),

  // API-241: action items across the signed-in person's meetings, those not yet moved on to a later meeting.
  endpoint(
    C['API-241'],
    async (ctx, { query }) => {
      const owner = query.owner === 'me' ? 'AND i.owner_person_id = :me' : query.owner === 'them' ? 'AND i.owner_person_id <> :me' : '';
      const state = query.state === 'open' ? 'AND i.done = 0' : query.state === 'done' ? 'AND i.done = 1' : '';
      const found = await wsAll<ItemRow & { scheduled_on: IsoDate; m_state: MeetingRow['state']; organizer_person_id: string; participant_person_id: string }>(
        ctx,
        `SELECT ${ITEM_COLUMNS}, m.scheduled_on, m.state AS m_state, m.organizer_person_id, m.participant_person_id
           FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id
          WHERE i.kind = 'action_item' AND (m.organizer_person_id = :me OR m.participant_person_id = :me) ${owner} ${state}
            AND NOT EXISTS (SELECT 1 FROM ws_meeting_item c WHERE c.carried_from_item_id = i.id)
          ORDER BY i.done, (i.due_on IS NULL), i.due_on, m.scheduled_on DESC, i.ordinal, i.id LIMIT ${WS_MEETING_LIMITS.listRows + 1}`,
        { me: ctx.actor.personId },
      );
      const shown = found.slice(0, WS_MEETING_LIMITS.listRows);
      const [people, items] = await Promise.all([
        peopleByIds(ctx, shown.flatMap((row) => [row.organizer_person_id, row.participant_person_id])),
        openItems(ctx, shown),
      ]);
      return {
        items: shown.flatMap((row, index) => {
          const item = items[index];
          const organizer = people.get(row.organizer_person_id);
          const participant = people.get(row.participant_person_id);
          if (item === undefined || organizer === undefined || participant === undefined) return [];
          return [{ item, meeting: { id: row.meeting_id, scheduledOn: row.scheduled_on, state: row.m_state, organizer, participant } }];
        }),
        hasMore: found.length > WS_MEETING_LIMITS.listRows,
      };
    },
    { content: true },
  ),

  // API-242: schedule a meeting with another person. The signed-in person organises it.
  endpoint(C['API-242'], async (ctx, { body }) => {
    if (body.participantId === ctx.actor.personId || !(await isActivePerson(ctx, body.participantId))) throw invalid(['participantId']);
    const on = futureOnly(ctx, body.scheduledOn);
    const id = uuid();
    const row: MeetingRow = {
      id,
      organizer_person_id: ctx.actor.personId,
      participant_person_id: body.participantId,
      scheduled_on: on,
      start_time: body.startTime,
      cadence: body.cadence,
      series_id: body.cadence === 'none' ? null : uuid(),
      state: 'scheduled',
      completed_at: null,
    };
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_meeting (id, organizer_person_id, participant_person_id, scheduled_on, start_time, cadence, series_id, state, completed_at, created_at, updated_at)
           VALUES (:id, :organizer, :participant, :on, :time, :cadence, :series, 'scheduled', NULL, :at, :at)`,
          { id, organizer: row.organizer_person_id, participant: row.participant_person_id, on, time: row.start_time, cadence: row.cadence, series: row.series_id, at: ctx.now },
        ),
        activity(ctx, { entityKind: 'meeting', entityId: id, action: 'scheduled', summary: `Scheduled a one-on-one for ${on}` }),
      ],
      { audit: meetingAudit(ctx, [id], ['scheduled_on', 'start_time', 'cadence', 'participant']) },
    );
    return summaryOf(ctx, row);
  }),

  // API-243: one meeting. Its two people get everything they may read; an administrator gets the header.
  endpoint(
    C['API-243'],
    async (ctx, { params }) => {
      const { row, access } = await loadMeeting(ctx, params.id);
      const withContent = access === 'participant';
      const reads = [peopleStmt(ctx, [row.organizer_person_id, row.participant_person_id])];
      if (withContent) {
        reads.push(
          prepare(ctx.db, `SELECT ${ITEM_COLUMNS} FROM ws_meeting_item i WHERE i.meeting_id = :id ORDER BY i.kind, i.ordinal, i.created_at, i.id`, { id: row.id }),
          // private notes: the author's own, and not at all while an administrator views as them
          prepare(
            ctx.db,
            `SELECT n.id, n.author_person_id, n.visibility, n.body_ct, n.updated_at FROM ws_meeting_note n
              WHERE n.meeting_id = :id AND (n.visibility = 'shared' OR (n.author_person_id = :me AND :private = 1))
              ORDER BY n.visibility, (n.author_person_id = :me) DESC, n.created_at, n.id`,
            { id: row.id, me: ctx.actor.personId, private: isViewOnly(ctx) ? 0 : 1 },
          ),
          row.series_id === null ? prepare(ctx.db, 'SELECT NULL AS id WHERE 0') : neighbourStmt(ctx, row, 'before'),
          row.series_id === null ? prepare(ctx.db, 'SELECT NULL AS id WHERE 0') : neighbourStmt(ctx, row, 'after'),
        );
      }
      const [peopleRows, itemRows, noteRows, before, after] = await wsRead(ctx, reads);
      const people = new Map((peopleRows ?? []).map((r) => [String(r.id), toPerson(r)]));
      if (!withContent) return { meeting: toSummary(ctx, row, people, { talkingPoints: 0, actionItems: 0 }), content: null };
      const items = await openItems(ctx, (itemRows ?? []) as unknown as ItemRow[]);
      const notes = (await openNotes(ctx, (noteRows ?? []) as unknown as NoteRow[])).filter(
        (note) => note.visibility === 'shared' || (note.authorId === ctx.actor.personId && !isViewOnly(ctx)),
      );
      const open = (kind: 'talking_point' | 'action_item') => items.filter((item) => item.kind === kind && !item.done && !item.carriedForward).length;
      return {
        meeting: toSummary(ctx, row, people, { talkingPoints: open('talking_point'), actionItems: open('action_item') }),
        content: {
          agenda: items.filter((item) => item.kind === 'talking_point'),
          actions: items.filter((item) => item.kind === 'action_item'),
          notes,
          previous: toRef((before?.[0] ?? undefined) as RefRow | undefined),
          next: toRef((after?.[0] ?? undefined) as RefRow | undefined),
        },
      };
    },
    { content: true },
  ),

  // API-244: move a meeting. For a repeating one, `this` moves it alone (the series keeps its rhythm); `following` moves
  // every meeting of the series still to come by as many days.
  endpoint(C['API-244'], async (ctx, { params, body }) => {
    const row = await loadForWrite(ctx, params.id);
    if (row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
    const on = futureOnly(ctx, body.scheduledOn);
    const dateMoved = on !== row.scheduled_on;
    const others = await otherScheduled(ctx, row);
    const whole = repeats(row) && body.scope === 'following';
    // the meeting's own move comes first, then its line; the rest of the series moves, the next one is made and the event is
    // written only if the line was made, which it is only if the move matched the meeting (it was still scheduled)
    const lineId = uuid();
    const moved = lineMade(lineId);
    const move = (id: string, date: IsoDate, gate?: WsWhen) =>
      prepare(ctx.db, `UPDATE ws_meeting SET scheduled_on = :on, start_time = :time, updated_at = :at WHERE id = :id AND state = 'scheduled'${gate === undefined ? '' : ` AND ${gate.sql}`}`, {
        on: date,
        time: body.startTime,
        at: ctx.now,
        id,
        ...gate?.params,
      });
    const changes = [move(row.id, on), activity(ctx, { id: lineId, entityKind: 'meeting', entityId: row.id, action: 'rescheduled', summary: `Moved the meeting to ${on}` }, CHANGED)];
    let next: WsMeetingRef | null = others[0] === undefined ? null : refOf(others[0].id, others[0].scheduled_on, 'scheduled');
    if (whole) {
      const shift = daysBetween(row.scheduled_on, on);
      for (const other of others) changes.push(move(other.id, later(addDays(other.scheduled_on, shift), ctx.today), moved));
    } else if (repeats(row) && dateMoved && others.length === 0) {
      // moving this one alone: the series keeps its rhythm, so the next one is made now, from the date it had
      const id = uuid();
      const nextOn = nextOccurrence(row.scheduled_on, row.cadence, later(row.scheduled_on, on));
      changes.push(nextMeetingStmt(ctx, row, id, nextOn, moved));
      next = refOf(id, nextOn, 'scheduled');
    }
    await wsWrite(ctx, changes, { audit: meetingAudit(ctx, [row.id], ['scheduled_on', 'start_time'], 'ws_meeting', moved) });
    return { changed: whole ? others.length + 1 : 1, next, carried: { talkingPoints: 0, actionItems: 0 } };
  }),

  // API-245: cancel a meeting. For a repeating one, `this` skips it (the series goes on, with its open items moved to the
  // next), `following` ends the series by cancelling every meeting of it still to come.
  endpoint(
    C['API-245'],
    async (ctx, { params, body }) => {
      const row = await loadForWrite(ctx, params.id);
      if (row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
      const others = await otherScheduled(ctx, row);
      const cancel = (where: string, binds: Record<string, string>) =>
        prepare(ctx.db, `UPDATE ws_meeting SET state = 'cancelled', updated_at = :at WHERE ${where} AND state = 'scheduled'`, { at: ctx.now, ...binds });
      // the meeting's own UPDATE comes first and then its line, which is made only if the UPDATE matched a row; the rest of
      // the batch (the next meeting, the carried items) and the event wait on that line
      const lineId = uuid();
      const cancelled = lineMade(lineId);
      const whole = repeats(row) && body.scope === 'following';
      if (!repeats(row) || whole) {
        // the series from this meeting's day on: one still scheduled before it is not "following" and stays as it is
        const changes = [
          repeats(row) && whole ? cancel('series_id = :series AND scheduled_on >= :on', { series: row.series_id, on: row.scheduled_on }) : cancel('id = :id', { id: row.id }),
          activity(ctx, { id: lineId, entityKind: 'meeting', entityId: row.id, action: 'cancelled', summary: others.length > 0 ? 'Cancelled the meeting and the ones after it' : 'Cancelled the meeting' }, CHANGED),
        ];
        await wsWrite(ctx, changes, { audit: meetingAudit(ctx, [row.id, ...others.map((o) => o.id)].slice(0, 100), ['state'], 'ws_meeting', cancelled) });
        return { changed: whole ? others.length + 1 : 1, next: null, carried: { talkingPoints: 0, actionItems: 0 } };
      }
      // skipping one meeting of a series: the next one is the one that waits, or is made now, and takes the open items
      const target = others[0] ?? null;
      const [items, room] = await Promise.all([openItemsOf(ctx, row.id), roomIn(ctx, target?.id ?? null)]);
      const targetId = target?.id ?? uuid();
      const targetOn = target?.scheduled_on ?? nextOccurrence(row.scheduled_on, row.cadence, later(row.scheduled_on, ctx.today));
      const carried = await carryStmts(ctx, row, targetId, items, cancelled, room);
      await wsWrite(
        ctx,
        [
          cancel('id = :id', { id: row.id }),
          activity(ctx, { id: lineId, entityKind: 'meeting', entityId: row.id, action: 'cancelled', summary: 'Cancelled the meeting' }, CHANGED),
          ...(target === null ? [nextMeetingStmt(ctx, row, targetId, targetOn, cancelled)] : []),
          ...carried.stmts,
        ],
        { audit: meetingAudit(ctx, [row.id, targetId], ['state'], 'ws_meeting', cancelled) },
      );
      return { changed: 1, next: refOf(targetId, targetOn, 'scheduled'), carried: { talkingPoints: carried.talkingPoints, actionItems: carried.actionItems } };
    },
    { content: true },
  ),

  // API-246: complete a meeting. A repeating one has its next made (or already waiting), and its unfinished talking
  // points and open action items move there.
  endpoint(
    C['API-246'],
    async (ctx, { params }) => {
      const row = await loadForWrite(ctx, params.id);
      if (row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
      const complete = prepare(ctx.db, `UPDATE ws_meeting SET state = 'completed', completed_at = :at, updated_at = :at WHERE id = :id AND state = 'scheduled'`, {
        at: ctx.now,
        id: row.id,
      });
      // the line comes straight after the UPDATE and is made only if it matched a row; the next meeting, the carried items
      // and the event wait on the line
      const lineId = uuid();
      const completed = lineMade(lineId);
      const log = activity(ctx, { id: lineId, entityKind: 'meeting', entityId: row.id, action: 'completed', summary: 'Completed the meeting' }, CHANGED);
      if (!repeats(row)) {
        await wsWrite(ctx, [complete, log], { audit: meetingAudit(ctx, [row.id], ['state', 'completed_at'], 'ws_meeting', completed) });
        return { changed: 1, next: null, carried: { talkingPoints: 0, actionItems: 0 } };
      }
      const [others, items] = await Promise.all([otherScheduled(ctx, row), openItemsOf(ctx, row.id)]);
      const target = others[0] ?? null;
      const room = await roomIn(ctx, target?.id ?? null);
      const targetId = target?.id ?? uuid();
      const targetOn = target?.scheduled_on ?? nextOccurrence(row.scheduled_on, row.cadence, later(row.scheduled_on, ctx.today));
      const carried = await carryStmts(ctx, row, targetId, items, completed, room);
      await wsWrite(ctx, [complete, log, ...(target === null ? [nextMeetingStmt(ctx, row, targetId, targetOn, completed)] : []), ...carried.stmts], {
        audit: meetingAudit(ctx, [row.id, targetId], ['state', 'completed_at'], 'ws_meeting', completed),
      });
      return { changed: 1, next: refOf(targetId, targetOn, 'scheduled'), carried: { talkingPoints: carried.talkingPoints, actionItems: carried.actionItems } };
    },
    { content: true },
  ),

  // API-247: add a talking point or an action item. Either person may, before or during the meeting.
  endpoint(
    C['API-247'],
    async (ctx, { params, body }) => {
      const row = await loadForWrite(ctx, params.id);
      if (row.state === 'cancelled') throw conflict('meeting_cancelled');
      if (body.kind === 'talking_point' && row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
      const ownerId = body.kind === 'action_item' ? (body.ownerId ?? ctx.actor.personId) : null;
      if (ownerId !== null && ownerId !== row.organizer_person_id && ownerId !== row.participant_person_id) throw invalid(['ownerId']);
      const id = uuid();
      const dueOn = body.kind === 'action_item' ? (body.dueOn ?? null) : null;
      const textCt = await seal(ctx, body.text, itemAt(id));
      // The cap and the next place are the write's own: counted and taken inside its transaction, so items added at the
      // same moment each get a place of their own and the 51st is refused, however many requests are in flight.
      const [placed] = await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO ws_meeting_item (id, meeting_id, kind, text_ct, author_person_id, owner_person_id, due_on, done, ordinal, carried_from_item_id, created_at, updated_at)
             VALUES (:id, :meeting, :kind, :text, :author, :owner, :due, 0,
                     COALESCE((SELECT MAX(x.ordinal) FROM ws_meeting_item x WHERE x.meeting_id = :meeting AND x.kind = :kind), -1) + 1, NULL, :at, :at)`,
            { id, meeting: row.id, kind: body.kind, text: textCt, author: ctx.actor.personId, owner: ownerId, due: dueOn, at: ctx.now },
          ),
        ],
        {
          audit: meetingAudit(ctx, [id], [body.kind], 'ws_meeting_item'),
          guards: [
            {
              ok: `(SELECT COUNT(*) FROM ws_meeting_item c WHERE c.meeting_id = :gMeeting AND c.kind = :gKind) < :gMax`,
              params: { gMeeting: row.id, gKind: body.kind, gMax: WS_MEETING_LIMITS.itemsPerKind },
              error: () => conflict('meeting_item_limit'),
            },
            // and the meeting is still open to it: a cancelled one takes nothing, a talking point wants one still scheduled
            {
              ok: body.kind === 'talking_point' ? `EXISTS (SELECT 1 FROM ws_meeting m WHERE m.id = :gMeeting AND m.state = 'scheduled')` : `EXISTS (SELECT 1 FROM ws_meeting m WHERE m.id = :gMeeting AND m.state <> 'cancelled')`,
              params: { gMeeting: row.id },
              error: () => conflict(body.kind === 'talking_point' ? 'meeting_not_scheduled' : 'meeting_cancelled'),
            },
          ],
          reads: [prepare(ctx.db, 'SELECT ordinal FROM ws_meeting_item WHERE id = :id', { id })],
        },
      );
      const ordinal = Number(placed?.[0]?.ordinal);
      return { id, kind: body.kind, text: body.text, authorId: ctx.actor.personId, ownerId, dueOn, done: false, ordinal, carriedOver: false, carriedForward: false };
    },
    { content: true },
  ),

  // API-248: change an item: tick it off, move it to the other person, change its due date, or reword it (its author only).
  // An action item stays changeable on a cancelled meeting, so one left open there can still be ticked off. An item that
  // has moved on to the next meeting is history: its copy there is the one to change.
  endpoint(
    C['API-248'],
    async (ctx, { params, body }) => {
      const row = await loadForWrite(ctx, params.id);
      const item = await wsFirst<ItemRow>(ctx, `SELECT ${ITEM_COLUMNS} FROM ws_meeting_item i WHERE i.id = :item AND i.meeting_id = :id`, { item: params.itemId, id: row.id });
      if (item === null) throw notFound('item_unknown');
      if (item.carried_forward === 1) throw conflict('item_moved_on');
      if (item.kind === 'talking_point' && row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
      if (item.kind === 'talking_point' && (body.ownerId !== undefined || body.dueOn !== undefined)) throw invalid(['ownerId', 'dueOn']);
      if (body.ownerId !== undefined && body.ownerId !== row.organizer_person_id && body.ownerId !== row.participant_person_id) throw invalid(['ownerId']);
      if (body.text !== undefined && item.author_person_id !== ctx.actor.personId) throw forbidden('item_not_author');
      const sets = ['updated_at = :at'];
      const binds: Record<string, string | number | null> = { at: ctx.now, item: item.id, meeting: row.id };
      if (body.text !== undefined) {
        sets.push('text_ct = :text');
        binds.text = await seal(ctx, body.text, itemAt(item.id));
      }
      if (body.done !== undefined) {
        sets.push('done = :done');
        binds.done = body.done ? 1 : 0;
      }
      if (body.ownerId !== undefined) {
        sets.push('owner_person_id = :owner');
        binds.owner = body.ownerId;
      }
      if (body.dueOn !== undefined) {
        sets.push('due_on = :due');
        binds.due = body.dueOn;
      }
      const fields = Object.keys(body);
      await wsWrite(ctx, [prepare(ctx.db, `UPDATE ws_meeting_item SET ${sets.join(', ')} WHERE id = :item AND meeting_id = :meeting`, binds)], {
        audit: meetingAudit(ctx, [item.id], fields, 'ws_meeting_item', CHANGED),
      });
      const text = body.text ?? (await open(ctx, item.text_ct, itemAt(item.id)));
      return toItem(
        {
          ...item,
          done: body.done === undefined ? item.done : body.done ? 1 : 0,
          owner_person_id: body.ownerId ?? item.owner_person_id,
          due_on: body.dueOn === undefined ? item.due_on : body.dueOn,
        },
        text,
      );
    },
    { content: true },
  ),

  // API-249: remove an item, by its author. Copies of it in a later meeting keep standing, no longer pointing back. A copy
  // is removed with the earlier items it continues (the same item, carried on, with the same author): left behind, the
  // one it moved on from would be open again and come back into the action items list.
  endpoint(C['API-249'], async (ctx, { params }) => {
    const row = await loadForWrite(ctx, params.id);
    const item = await wsFirst<{ id: string; kind: ItemRow['kind']; author_person_id: string }>(
      ctx,
      'SELECT id, kind, author_person_id FROM ws_meeting_item WHERE id = :item AND meeting_id = :id',
      { item: params.itemId, id: row.id },
    );
    if (item === null) throw notFound('item_unknown');
    if (item.author_person_id !== ctx.actor.personId) throw forbidden('item_not_author');
    if (item.kind === 'talking_point' && row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
    // the item and the chain it was carried along, back to where it was first written: read first, so the audit event
    // names every row it removes
    const chain = await wsAll<{ id: string }>(
      ctx,
      `WITH RECURSIVE chain(id, from_id, depth) AS (
         SELECT id, carried_from_item_id, 0 FROM ws_meeting_item WHERE id = :item AND meeting_id = :meeting
         UNION ALL
         SELECT i.id, i.carried_from_item_id, c.depth + 1 FROM ws_meeting_item i JOIN chain c ON i.id = c.from_id WHERE c.depth < 99)
       SELECT id FROM chain ORDER BY depth`,
      { item: item.id, meeting: row.id },
    );
    const ids = chain.map((link) => link.id);
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, 'UPDATE ws_meeting_item SET carried_from_item_id = NULL WHERE carried_from_item_id = :item', { item: item.id }),
        // one statement, so the self-reference is checked once the whole chain is gone
        prepare(ctx.db, 'DELETE FROM ws_meeting_item WHERE id IN (SELECT value FROM json_each(:ids))', { ids: JSON.stringify(ids) }),
      ],
      // the DELETE comes last: if it removed nothing (another request got there first) there is nothing to record
      { audit: meetingAudit(ctx, ids, ['removed'], 'ws_meeting_item', CHANGED) },
    );
    return { id: item.id };
  }),

  // API-250: put the talking points in a new order. The body names every one of them, once.
  endpoint(C['API-250'], async (ctx, { params, body }) => {
    const row = await loadForWrite(ctx, params.id);
    if (row.state !== 'scheduled') throw conflict('meeting_not_scheduled');
    const current = await wsAll<{ id: string }>(
      ctx,
      `SELECT id FROM ws_meeting_item WHERE meeting_id = :id AND kind = 'talking_point' ORDER BY ordinal, created_at, id LIMIT 200`,
      { id: row.id },
    );
    const wanted = new Set(body.itemIds);
    if (wanted.size !== body.itemIds.length || wanted.size !== current.length || current.some((item) => !wanted.has(item.id))) throw invalid(['itemIds']);
    await wsWrite(
      ctx,
      body.itemIds.map((id, ordinal) =>
        prepare(ctx.db, `UPDATE ws_meeting_item SET ordinal = :ordinal, updated_at = :at WHERE id = :id AND meeting_id = :meeting AND kind = 'talking_point'`, {
          ordinal,
          at: ctx.now,
          id,
          meeting: row.id,
        }),
      ),
      { audit: meetingAudit(ctx, [row.id], ['ordinal']) },
    );
    return { itemIds: body.itemIds };
  }),

  // API-251: save the signed-in person's note of one visibility, which replaces their last; empty removes it. A private
  // note is never written to or read by anyone else: another person's is not found.
  endpoint(
    C['API-251'],
    async (ctx, { params, body }) => {
      const row = await loadForWrite(ctx, params.id);
      if (row.state === 'cancelled') throw conflict('meeting_cancelled');
      // One note a person, meeting and visibility, held by the write itself (no unique key backs it): a first save only if
      // there is still none, and a replacement only if the note is still there. A save that lost a race to another save or
      // a removal of the same note reads the note again and writes once more, so the answer is the one it always was.
      const save = async (): Promise<WsMeetingNote | null> => {
        const existing = await wsFirst<{ id: string }>(
          ctx,
          `SELECT id FROM ws_meeting_note WHERE meeting_id = :id AND author_person_id = :me AND visibility = :visibility ORDER BY created_at, id LIMIT 1`,
          { id: row.id, me: ctx.actor.personId, visibility: body.visibility },
        );
        if (body.body === '') {
          if (existing !== null) {
            // removing a note another request has just removed changes nothing, so records nothing
            await wsWrite(ctx, [prepare(ctx.db, 'DELETE FROM ws_meeting_note WHERE id = :note AND author_person_id = :me', { note: existing.id, me: ctx.actor.personId })], {
              audit: meetingAudit(ctx, [existing.id], ['body', body.visibility], 'ws_meeting_note', CHANGED),
            });
          }
          return null;
        }
        const id = existing?.id ?? uuid();
        const bodyCt = await seal(ctx, body.body, noteAt(id));
        const statement =
          existing === null
            ? prepare(
                ctx.db,
                `INSERT INTO ws_meeting_note (id, meeting_id, author_person_id, visibility, body_ct, created_at, updated_at) VALUES (:id, :meeting, :me, :visibility, :body, :at, :at)`,
                { id, meeting: row.id, me: ctx.actor.personId, visibility: body.visibility, body: bodyCt, at: ctx.now },
              )
            : prepare(ctx.db, 'UPDATE ws_meeting_note SET body_ct = :body, updated_at = :at WHERE id = :id AND author_person_id = :me', {
                id,
                me: ctx.actor.personId,
                body: bodyCt,
                at: ctx.now,
              });
        await wsWrite(ctx, [statement], {
          audit: meetingAudit(ctx, [id], ['body', body.visibility], 'ws_meeting_note'),
          guards: [
            existing === null
              ? {
                  ok: `NOT EXISTS (SELECT 1 FROM ws_meeting_note n WHERE n.meeting_id = :gMeeting AND n.author_person_id = :gMe AND n.visibility = :gVisibility)`,
                  params: { gMeeting: row.id, gMe: ctx.actor.personId, gVisibility: body.visibility },
                  error: () => conflict('meeting_note_changed'),
                }
              : {
                  ok: `EXISTS (SELECT 1 FROM ws_meeting_note n WHERE n.id = :gNote AND n.author_person_id = :gMe)`,
                  params: { gNote: id, gMe: ctx.actor.personId },
                  error: () => conflict('meeting_note_changed'),
                },
          ],
        });
        return { id, authorId: ctx.actor.personId, visibility: body.visibility, body: body.body, updatedAt: ctx.now };
      };
      let note: WsMeetingNote | null;
      try {
        note = await save();
      } catch (e) {
        if (!(e instanceof AppError) || e.reason !== 'meeting_note_changed') throw e;
        note = await save();
      }
      return { note };
    },
    { content: true },
  ),
];
