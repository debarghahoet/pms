// One-on-ones (API-240 to API-259; paths under /api/v1/one-on-ones): a meeting between two people with a shared agenda,
// notes (shared, or private to their author) and action items. Only the two people may read or write its content;
// an administrator sees that it exists (who, when, which state) and nothing more. Every schema name starts with
// `WsMeeting`: the index re-exports every contract file with `export *`. See docs/dev/workspace.md.
//
// Paths: the meeting's own routes sit under `/meetings/:id`, so `/action-items` can never be read as a meeting's id.
import { z } from 'zod';
import { BusinessDate, Count, EmptyBody, Id, Instant } from './http.ts';
import { WS_MEETING_CADENCE, WS_MEETING_ITEM_KIND, WS_MEETING_NOTE_VISIBILITY, WS_MEETING_STATE } from './ws-enums.ts';
import { type WsEndpoint, WsPerson } from './ws-org.ts';

/** What the tables allow, and a little less where a screen needs room: the text limits a screen validates against. */
export const WS_MEETING_LIMITS = {
  /** A talking point's or action item's text, in characters. */
  itemText: 500,
  /** A note's body, in characters. */
  noteBody: 4000,
  /** Talking points, and action items, a meeting may hold: each. */
  itemsPerKind: 50,
  /** Rows a list answers with; one more is read to know whether there are more. */
  listRows: 100,
} as const;

export const WsMeetingCadence = z.enum(WS_MEETING_CADENCE);
export type WsMeetingCadence = z.infer<typeof WsMeetingCadence>;
export const WsMeetingState = z.enum(WS_MEETING_STATE);
export type WsMeetingState = z.infer<typeof WsMeetingState>;
export const WsMeetingItemKind = z.enum(WS_MEETING_ITEM_KIND);
export type WsMeetingItemKind = z.infer<typeof WsMeetingItemKind>;
export const WsMeetingNoteVisibility = z.enum(WS_MEETING_NOTE_VISIBILITY);
export type WsMeetingNoteVisibility = z.infer<typeof WsMeetingNoteVisibility>;

/** A time of day in IST, `HH:MM` on the 24-hour clock. */
export const WsMeetingTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** What a change to a repeating meeting applies to: this meeting only, or this one and every one after it. */
export const WsMeetingScope = z.enum(['this', 'following']);
export type WsMeetingScope = z.infer<typeof WsMeetingScope>;

const ItemText = z.string().trim().min(1).max(WS_MEETING_LIMITS.itemText);

/**
 * A meeting as a list shows it. `access` is `participant` for the two people in it and `admin` for an administrator
 * looking in: then `open` is null, since even how much is on the agenda is theirs.
 */
export const WsMeetingSummary = z.strictObject({
  id: Id,
  organizer: WsPerson,
  participant: WsPerson,
  scheduledOn: BusinessDate,
  startTime: WsMeetingTime.nullable(),
  cadence: WsMeetingCadence,
  state: WsMeetingState,
  completedAt: Instant.nullable(),
  access: z.enum(['participant', 'admin']),
  /** Talking points and action items not yet ticked off and not carried to a later meeting. */
  open: z.strictObject({ talkingPoints: Count, actionItems: Count }).nullable(),
});
export type WsMeetingSummary = z.infer<typeof WsMeetingSummary>;

/** A talking point or an action item. `ownerId` and `dueOn` belong to action items only. */
export const WsMeetingItem = z.strictObject({
  id: Id,
  kind: WsMeetingItemKind,
  text: z.string(),
  authorId: Id,
  ownerId: Id.nullable(),
  dueOn: BusinessDate.nullable(),
  done: z.boolean(),
  ordinal: z.int().min(0),
  /** It continues an open item of the meeting before it. */
  carriedOver: z.boolean(),
  /** It was open when its meeting ended, and has moved to the next one. */
  carriedForward: z.boolean(),
});
export type WsMeetingItem = z.infer<typeof WsMeetingItem>;

/** A note: `shared` ones are the other person's to read too, `private` ones only their author's, ever. */
export const WsMeetingNote = z.strictObject({
  id: Id,
  authorId: Id,
  visibility: WsMeetingNoteVisibility,
  body: z.string(),
  updatedAt: Instant,
});
export type WsMeetingNote = z.infer<typeof WsMeetingNote>;

/** A meeting named by its date, for a link to the one before or after it in a series. */
export const WsMeetingRef = z.strictObject({ id: Id, scheduledOn: BusinessDate, state: WsMeetingState });
export type WsMeetingRef = z.infer<typeof WsMeetingRef>;

/** The actor's own figures for the top of the list. Counts are the actor's, whatever view the list shows. */
export const WsMeetingFigures = z.strictObject({
  /** The next scheduled meeting from today on, or null. */
  next: WsMeetingSummary.nullable(),
  /** Meetings still scheduled, today or earlier too (a meeting nobody marked done). */
  upcoming: Count,
  /** Action items the actor owns and has not done. */
  openActionItems: Count,
  /** Of those, the ones due before today. */
  overdueActionItems: Count,
  /** Meetings completed in the last 30 days (today and the 29 days before). */
  completedLast30: Count,
  /** Meetings completed in the 30 days before those. */
  completedPrevious30: Count,
});
export type WsMeetingFigures = z.infer<typeof WsMeetingFigures>;

export const WsMeetingListQuery = z.strictObject({
  /** `upcoming`: still scheduled, soonest first. `past`: completed or cancelled, latest first. */
  view: z.enum(['upcoming', 'past']).default('upcoming'),
  /** `everyone` is an administrator's: every meeting, as headers only. */
  scope: z.enum(['mine', 'everyone']).default('mine'),
});
export const WsMeetingList = z.strictObject({
  items: z.array(WsMeetingSummary).max(WS_MEETING_LIMITS.listRows),
  hasMore: z.boolean(),
  figures: WsMeetingFigures,
});
export type WsMeetingList = z.infer<typeof WsMeetingList>;

export const WsMeetingActionsQuery = z.strictObject({
  /** Whose items: the actor's, the other person's, or both. */
  owner: z.enum(['me', 'them', 'all']).default('me'),
  state: z.enum(['open', 'done', 'all']).default('open'),
});
/** An action item with the meeting it belongs to, for the list across meetings. */
export const WsMeetingActionRow = z.strictObject({
  item: WsMeetingItem,
  meeting: z.strictObject({ id: Id, scheduledOn: BusinessDate, state: WsMeetingState, organizer: WsPerson, participant: WsPerson }),
});
export type WsMeetingActionRow = z.infer<typeof WsMeetingActionRow>;
export const WsMeetingActions = z.strictObject({
  items: z.array(WsMeetingActionRow).max(WS_MEETING_LIMITS.listRows),
  hasMore: z.boolean(),
});
export type WsMeetingActions = z.infer<typeof WsMeetingActions>;

export const WsMeetingCreate = z.strictObject({
  participantId: Id,
  scheduledOn: BusinessDate,
  startTime: WsMeetingTime.nullable().default(null),
  cadence: WsMeetingCadence.default('none'),
});
export type WsMeetingCreate = z.infer<typeof WsMeetingCreate>;

export const WsMeetingParams = z.strictObject({ id: Id });
export const WsMeetingItemParams = z.strictObject({ id: Id, itemId: Id });

/** A meeting's page. `content` is null for an administrator who is not one of the two people. */
export const WsMeeting = z.strictObject({
  meeting: WsMeetingSummary,
  content: z
    .strictObject({
      agenda: z.array(WsMeetingItem).max(WS_MEETING_LIMITS.itemsPerKind * 4),
      actions: z.array(WsMeetingItem).max(WS_MEETING_LIMITS.itemsPerKind * 4),
      notes: z.array(WsMeetingNote).max(20),
      previous: WsMeetingRef.nullable(),
      next: WsMeetingRef.nullable(),
    })
    .nullable(),
});
export type WsMeeting = z.infer<typeof WsMeeting>;

export const WsMeetingReschedule = z.strictObject({
  scheduledOn: BusinessDate,
  startTime: WsMeetingTime.nullable(),
  /** Only a repeating meeting asks; for any other `this` and `following` mean the same. */
  scope: WsMeetingScope.default('this'),
});
export type WsMeetingReschedule = z.infer<typeof WsMeetingReschedule>;

export const WsMeetingCancel = z.strictObject({ scope: WsMeetingScope.default('this') });
export type WsMeetingCancel = z.infer<typeof WsMeetingCancel>;

/** What a reschedule, a cancel or a completion did to the series. */
export const WsMeetingOutcome = z.strictObject({
  /** Meetings changed: this one and, for `following`, the rest. */
  changed: Count,
  /** The meeting that takes the series on, when one was made or already waits. */
  next: WsMeetingRef.nullable(),
  /** Unfinished items moved to `next`. */
  carried: z.strictObject({ talkingPoints: Count, actionItems: Count }),
});
export type WsMeetingOutcome = z.infer<typeof WsMeetingOutcome>;

export const WsMeetingItemAdd = z
  .strictObject({
    kind: WsMeetingItemKind,
    text: ItemText,
    /** An action item's owner: one of the two people; the actor when left out. */
    ownerId: Id.nullable().optional(),
    dueOn: BusinessDate.nullable().optional(),
  })
  .refine((body) => body.kind === 'action_item' || (body.ownerId == null && body.dueOn == null), { path: ['kind'], message: 'Only an action item has an owner and a due date.' });
export type WsMeetingItemAdd = z.infer<typeof WsMeetingItemAdd>;

export const WsMeetingItemUpdate = z
  .strictObject({
    text: ItemText.optional(),
    done: z.boolean().optional(),
    ownerId: Id.optional(),
    dueOn: BusinessDate.nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Change at least one thing.' });
export type WsMeetingItemUpdate = z.infer<typeof WsMeetingItemUpdate>;

export const WsMeetingRemoved = z.strictObject({ id: Id });

export const WsMeetingReorder = z.strictObject({ itemIds: z.array(Id).min(1).max(WS_MEETING_LIMITS.itemsPerKind * 4) });
export const WsMeetingOrder = z.strictObject({ itemIds: z.array(Id).max(WS_MEETING_LIMITS.itemsPerKind * 4) });

/**
 * Saves the actor's one note of this visibility on this meeting: it replaces the last one they saved, and an empty
 * body removes it. Each person has at most one shared and one private note a meeting.
 */
export const WsMeetingNoteSave = z.strictObject({
  visibility: WsMeetingNoteVisibility,
  body: z.string().trim().max(WS_MEETING_LIMITS.noteBody),
});
export type WsMeetingNoteSave = z.infer<typeof WsMeetingNoteSave>;
export const WsMeetingNoteSaved = z.strictObject({ note: WsMeetingNote.nullable() });
export type WsMeetingNoteSaved = z.infer<typeof WsMeetingNoteSaved>;

export const WS_MEETINGS_ENDPOINTS = {
  'API-240': { id: 'API-240', method: 'GET', path: '/api/v1/one-on-ones', query: WsMeetingListQuery, response: WsMeetingList },
  'API-241': { id: 'API-241', method: 'GET', path: '/api/v1/one-on-ones/action-items', query: WsMeetingActionsQuery, response: WsMeetingActions },
  'API-242': { id: 'API-242', method: 'POST', path: '/api/v1/one-on-ones/meetings', body: WsMeetingCreate, response: WsMeetingSummary },
  'API-243': { id: 'API-243', method: 'GET', path: '/api/v1/one-on-ones/meetings/:id', params: WsMeetingParams, response: WsMeeting },
  'API-244': { id: 'API-244', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/update', params: WsMeetingParams, body: WsMeetingReschedule, response: WsMeetingOutcome },
  'API-245': { id: 'API-245', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/cancel', params: WsMeetingParams, body: WsMeetingCancel, response: WsMeetingOutcome },
  'API-246': { id: 'API-246', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/complete', params: WsMeetingParams, body: EmptyBody, response: WsMeetingOutcome },
  'API-247': { id: 'API-247', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/items', params: WsMeetingParams, body: WsMeetingItemAdd, response: WsMeetingItem },
  'API-248': { id: 'API-248', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/items/:itemId/update', params: WsMeetingItemParams, body: WsMeetingItemUpdate, response: WsMeetingItem },
  'API-249': { id: 'API-249', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/items/:itemId/delete', params: WsMeetingItemParams, response: WsMeetingRemoved },
  'API-250': { id: 'API-250', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/agenda/reorder', params: WsMeetingParams, body: WsMeetingReorder, response: WsMeetingOrder },
  'API-251': { id: 'API-251', method: 'POST', path: '/api/v1/one-on-ones/meetings/:id/notes', params: WsMeetingParams, body: WsMeetingNoteSave, response: WsMeetingNoteSaved },
} as const satisfies Record<string, WsEndpoint>;
