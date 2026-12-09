// What the meetings module reads: a meeting and who may open it, the open counts a list shows, items and notes as the
// contract names them. Who may do what (docs/dev/workspace.md): only the two people in a meeting; an administrator
// sees that it exists and nothing in it; anyone else has no basis to know of it, so it does not exist for them.
import type { WsMeetingItem, WsMeetingNote, WsMeetingRef, WsMeetingState, WsMeetingSummary, WsPerson } from '@pms/contracts/api';
import type { IsoDate } from '@pms/platform/time';
import { forbidden, notFound, open, prepare, type Stmt, wsFirst, type WsContext, type WsRow } from '../core/index.ts';

export interface MeetingRow {
  readonly id: string;
  readonly organizer_person_id: string;
  readonly participant_person_id: string;
  readonly scheduled_on: IsoDate;
  readonly start_time: string | null;
  readonly cadence: WsMeetingSummary['cadence'];
  readonly series_id: string | null;
  readonly state: WsMeetingState;
  readonly completed_at: string | null;
}

export const MEETING_COLUMNS =
  'm.id, m.organizer_person_id, m.participant_person_id, m.scheduled_on, m.start_time, m.cadence, m.series_id, m.state, m.completed_at';

/** SQL: items of meeting `m` not ticked off and not already moved to the next meeting. */
const OPEN_OF_KIND = (kind: string): string =>
  `(SELECT COUNT(*) FROM ws_meeting_item i WHERE i.meeting_id = m.id AND i.kind = '${kind}' AND i.done = 0
      AND NOT EXISTS (SELECT 1 FROM ws_meeting_item c WHERE c.carried_from_item_id = i.id))`;
/** Columns for a list row: the meeting and how much of it is open. */
export const MEETING_LIST_COLUMNS = `${MEETING_COLUMNS}, ${OPEN_OF_KIND('talking_point')} AS open_points, ${OPEN_OF_KIND('action_item')} AS open_actions`;

export type Access = 'participant' | 'admin';

export const isParticipant = (ctx: WsContext, row: Pick<MeetingRow, 'organizer_person_id' | 'participant_person_id'>): boolean =>
  row.organizer_person_id === ctx.actor.personId || row.participant_person_id === ctx.actor.personId;

/** The meeting, and how the signed-in person may know it. No basis at all is the same answer as no such meeting. */
export async function loadMeeting(ctx: WsContext, id: string): Promise<{ readonly row: MeetingRow; readonly access: Access }> {
  const row = await wsFirst<MeetingRow>(ctx, `SELECT ${MEETING_COLUMNS} FROM ws_meeting m WHERE m.id = :id`, { id });
  if (row === null) throw notFound('meeting_unknown');
  if (isParticipant(ctx, row)) return { row, access: 'participant' };
  if (ctx.actor.isAdmin) return { row, access: 'admin' };
  throw notFound('meeting_no_basis');
}

/** For a write: the meeting, when the signed-in person is one of its two people. An administrator may see it, not change it. */
export async function loadForWrite(ctx: WsContext, id: string): Promise<MeetingRow> {
  const { row, access } = await loadMeeting(ctx, id);
  if (access !== 'participant') throw forbidden('meeting_not_participant');
  return row;
}

/** The other person of a meeting, from the signed-in person's side. */
export const otherOf = (ctx: WsContext, row: Pick<MeetingRow, 'organizer_person_id' | 'participant_person_id'>): string =>
  row.organizer_person_id === ctx.actor.personId ? row.participant_person_id : row.organizer_person_id;

export function toSummary(
  ctx: WsContext,
  row: MeetingRow,
  people: ReadonlyMap<string, WsPerson>,
  counts: { readonly talkingPoints: number; readonly actionItems: number },
): WsMeetingSummary {
  const organizer = people.get(row.organizer_person_id);
  const participant = people.get(row.participant_person_id);
  if (organizer === undefined || participant === undefined) throw notFound('meeting_person_missing');
  const access = isParticipant(ctx, row) ? 'participant' : 'admin';
  return {
    id: row.id,
    organizer,
    participant,
    scheduledOn: row.scheduled_on,
    startTime: row.start_time,
    cadence: row.cadence,
    state: row.state,
    completedAt: row.completed_at,
    access,
    // how much is on an agenda is the two people's: an administrator's header has none of it
    open: access === 'participant' ? { talkingPoints: counts.talkingPoints, actionItems: counts.actionItems } : null,
  };
}

/** A list row's counts, selected with MEETING_LIST_COLUMNS. */
export const countsOf = (row: WsRow): { talkingPoints: number; actionItems: number } => ({
  talkingPoints: Number(row.open_points ?? 0),
  actionItems: Number(row.open_actions ?? 0),
});

export interface ItemRow {
  readonly id: string;
  readonly meeting_id: string;
  readonly kind: WsMeetingItem['kind'];
  readonly text_ct: string;
  readonly author_person_id: string;
  readonly owner_person_id: string | null;
  readonly due_on: string | null;
  readonly done: number;
  readonly ordinal: number;
  readonly carried_from_item_id: string | null;
  readonly carried_forward: number;
}

export const ITEM_COLUMNS = `i.id, i.meeting_id, i.kind, i.text_ct, i.author_person_id, i.owner_person_id, i.due_on, i.done, i.ordinal,
  i.carried_from_item_id, EXISTS (SELECT 1 FROM ws_meeting_item c WHERE c.carried_from_item_id = i.id) AS carried_forward`;

export const itemAt = (id: string) => ({ table: 'ws_meeting_item', column: 'text_ct', rowId: id }) as const;
export const noteAt = (id: string) => ({ table: 'ws_meeting_note', column: 'body_ct', rowId: id }) as const;

/**
 * Runs `read` (an open or a seal) over every row. The first opens alone so that the key is fetched once and kept; the rest follow
 * together, since each would otherwise miss the cache and spend a query of the request's 20.
 */
export async function mapAll<T>(rows: readonly T[], read: (row: T) => Promise<string>): Promise<string[]> {
  const [first, ...rest] = rows;
  if (first === undefined) return [];
  const head = await read(first);
  return [head, ...(await Promise.all(rest.map(read)))];
}

export function toItem(row: ItemRow, text: string): WsMeetingItem {
  return {
    id: row.id,
    kind: row.kind,
    text,
    authorId: row.author_person_id,
    ownerId: row.owner_person_id,
    dueOn: row.due_on,
    done: row.done === 1,
    ordinal: row.ordinal,
    carriedOver: row.carried_from_item_id !== null,
    carriedForward: row.carried_forward === 1,
  };
}

export async function openItems(ctx: WsContext, rows: readonly ItemRow[]): Promise<WsMeetingItem[]> {
  const texts = await mapAll(rows, (row) => open(ctx, row.text_ct, itemAt(row.id)));
  return rows.map((row, index) => toItem(row, texts[index] ?? ''));
}

export interface NoteRow {
  readonly id: string;
  readonly author_person_id: string;
  readonly visibility: WsMeetingNote['visibility'];
  readonly body_ct: string;
  readonly updated_at: string;
}

export async function openNotes(ctx: WsContext, rows: readonly NoteRow[]): Promise<WsMeetingNote[]> {
  const bodies = await mapAll(rows, (row) => open(ctx, row.body_ct, noteAt(row.id)));
  return rows.map((row, index) => ({ id: row.id, authorId: row.author_person_id, visibility: row.visibility, body: bodies[index] ?? '', updatedAt: row.updated_at }));
}

export interface RefRow {
  readonly id: string;
  readonly scheduled_on: string;
  readonly state: WsMeetingState;
}

export const toRef = (row: RefRow | undefined): WsMeetingRef | null => (row === undefined ? null : { id: row.id, scheduledOn: row.scheduled_on, state: row.state });

/** The meeting before or after `row` in its series, by date. */
export function neighbourStmt(ctx: WsContext, row: MeetingRow, direction: 'before' | 'after'): Stmt {
  const [cmp, order] = direction === 'before' ? ['<', 'DESC'] : ['>', 'ASC'];
  return prepare(
    ctx.db,
    `SELECT id, scheduled_on, state FROM ws_meeting WHERE series_id = :series AND id <> :id AND scheduled_on ${cmp} :on
       ORDER BY scheduled_on ${order}, id LIMIT 1`,
    { series: row.series_id ?? '', id: row.id, on: row.scheduled_on },
  );
}
