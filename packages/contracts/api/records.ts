// Check-ins (WI-LL-15; 08 §5.4, §7.3, §7.4, §A4.10): start, autosave, discard, submit, amend, acknowledge, versions,
// carry-forward and the subject's own action items (API-010, API-012, API-014 to API-020). The bodies are 08 §7.4's,
// with bounds raised to the configuration's own maxima where 13 overrides 08 §4 (Form, CFG-047; Acknowledge,
// CFG-100). The views are (proposal): 08 §6.5's `full` and `metadata`, with the fields SCR-04 and SCR-05 show.
// The schemas check shape only. The form of the record's programme version, the window, who may act and the
// reasons an amend needs are the guards' (08 §5.4).
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { Form } from '../config/form.ts';
import { ACK_STATE, ACTION_ITEM_OWNER, ACTION_ITEM_STATE, RECORD_KIND, RECORD_STATE } from '../enums.ts';
import { BusinessDate, Count, EmptyBody, type Endpoint, Id, Instant } from './http.ts';
import { OrgUnitRef, PersonRef, ProgrammeRef } from './refs.ts';

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;

/**
 * One answer, by question id and type (08 §7.4). Bounds are the largest any form allows: a form then narrows them
 * (pointers to 2–3 of 280 characters for Tech, 09 SCR-04). A rating may use a team scale of up to 9 points (D4).
 */
export const Answer = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), questionId: Key, value: z.string().max(4000) }),
  z.strictObject({ type: z.literal('pointers'), questionId: Key, value: z.array(z.string().max(500)).max(10) }),
  z.strictObject({ type: z.literal('rating'), questionId: Key, value: z.int().min(1).max(9) }),
  z.strictObject({ type: z.literal('choice'), questionId: Key, value: Key }),
  z.strictObject({ type: z.literal('concern_flag'), questionId: Key, value: z.boolean(), note: z.string().max(300).optional() }), // D30
  z.strictObject({ type: z.literal('links'), questionId: Key, value: z.array(z.url({ protocol: /^https$/ })).max(10) }), // D65
  z.strictObject({ type: z.literal('anchored_3pt'), questionId: Key, value: z.int().min(1).max(3) }),
  z.strictObject({ type: z.literal('date'), questionId: Key, value: BusinessDate }),
]);
export type Answer = z.infer<typeof Answer>;

/** An action item's text: content (06 §7.1), at most 300 characters (08 §7.4). */
export const ActionItemText = z.string().min(1).max(300);

/**
 * An action item in a draft or a submission (08 §7.4). With an `id`, an existing item: one carried forward from an
 * earlier check-in, closed as `done` or `dropped` or kept `open` (T5, 09 SCR-04). Without one, a new item.
 */
export const ActionItemInput = z.strictObject({
  id: Id.optional(),
  text: ActionItemText,
  owner: z.enum(ACTION_ITEM_OWNER),
  dueOn: BusinessDate.optional(),
  state: z.enum(ACTION_ITEM_STATE),
});
export type ActionItemInput = z.infer<typeof ActionItemInput>;

/** `recordOn` is the conversation date (`record_on`). A form has at most 20 questions, so 20 answers, each once. */
const DraftShape = z.strictObject({
  recordOn: BusinessDate,
  answers: z.array(Answer).max(20),
  actionItems: z.array(ActionItemInput).max(20),
});
const answersOnce = (d: { answers: readonly Answer[] }) => unique(d.answers.map((a) => a.questionId));
const itemsOnce = (d: { actionItems: readonly ActionItemInput[] }) => unique(d.actionItems.flatMap((i) => (i.id === undefined ? [] : [i.id])));
const EACH_QUESTION_ONCE = { path: ['answers'], error: 'each question once' };
const EACH_ITEM_ONCE = { path: ['actionItems'], error: 'each item once' };

/** API-015: the author's draft, with `If-Match` (B-05). */
export const DraftBody = DraftShape.refine(answersOnce, EACH_QUESTION_ONCE).refine(itemsOnce, EACH_ITEM_ONCE);
export type DraftBody = z.infer<typeof DraftBody>;
/** API-017: the same content, validated again against the version's form (08 §7.4, B-04). */
export const SubmitBody = DraftBody;
/** An amend's reason (08 §7.4). `returned` is a resubmission after API-021's return for edit. */
export const AMEND_REASONS = ['correction', 'returned', 'added_detail', 'other'] as const;
/** API-018: new content and a reason; the result is a new version and acknowledgement opens again (D87, B-08). */
export const AmendBody = DraftShape.extend({ reasonCode: z.enum(AMEND_REASONS), reasonNote: z.string().max(300).optional() })
  .refine(answersOnce, EACH_QUESTION_ONCE)
  .refine(itemsOnce, EACH_ITEM_ONCE);
export type AmendBody = z.infer<typeof AmendBody>;
/** API-019: the subject's optional note (D83), up to the 1000 characters CFG-100 allows; the programme may allow fewer. */
export const AcknowledgeBody = z.strictObject({ note: z.string().trim().min(1).max(1000).optional() });
/** API-010: the subject closes one of their own action items. */
export const ActionItemDoneBody = z.strictObject({ state: z.literal('done') });

/** An action item as its subject and the record's readers see it. `carriedCount` counts the check-ins it survived. */
export const ActionItem = z.strictObject({
  id: Id,
  text: ActionItemText,
  owner: z.enum(ACTION_ITEM_OWNER),
  dueOn: BusinessDate.nullable(),
  state: z.enum(ACTION_ITEM_STATE),
  carriedCount: Count,
  originRecordId: Id,
  createdOn: BusinessDate,
});
export type ActionItem = z.infer<typeof ActionItem>;

/** API-015's answer: the draft's new version, for the next `If-Match`. */
export const DraftSaved = z.strictObject({ version: z.int().min(1), savedAt: Instant });

/**
 * 09 §3.6's "Visible to" line, computed by the API from the policy (AZ-41, UX-02; 08 §6.7): the named people who can
 * see the record, each with their relation. `until` is a delegate's last day, or a reviewer's window close;
 * `department` names a department head's department. The line's fixed clauses follow from the record's kind.
 */
export const VISIBLE_TO_RELATIONS = ['subject', 'author', 'manager', 'delegate', 'reviewer', 'department_head', 'skip_level'] as const;
export const VisibleTo = z
  .array(
    z.strictObject({
      relation: z.enum(VISIBLE_TO_RELATIONS),
      person: PersonRef,
      until: BusinessDate.nullable(),
      department: OrgUnitRef.nullable(),
    }),
  )
  .max(20);

/** One version in SCR-05's version list: who submitted it, on whose behalf, and why it changed. */
export const VersionSummary = z.strictObject({
  seq: z.int().min(1),
  submittedAt: Instant,
  submittedBy: PersonRef,
  onBehalfOf: PersonRef.nullable(),
  amendReasonCode: z.enum(AMEND_REASONS).nullable(), // null for seq 1
});

/** API-020: one immutable version (BR-32), with the action items it lists in their current state. */
export const RecordVersion = VersionSummary.extend({
  recordId: Id,
  recordOn: BusinessDate,
  answers: z.array(Answer),
  actionItems: z.array(ActionItem),
});
export type RecordVersion = z.infer<typeof RecordVersion>;

/** What every reader of a record sees: metadata (06 §7.1), including the concern flag and the acknowledgement state. */
const RecordMetadataShape = {
  id: Id,
  kind: z.enum(RECORD_KIND),
  state: z.enum(RECORD_STATE),
  programme: ProgrammeRef,
  cycleId: Id.nullable(),
  assignmentId: Id.nullable(),
  componentKey: Key,
  subject: PersonRef,
  author: PersonRef,
  onBehalfOf: PersonRef.nullable(), // a delegate's record: "by X on behalf of Y" (09 SCR-05)
  recordOn: BusinessDate,
  currentSeq: Count, // 0 until the first submission
  version: z.int().min(1), // the row's version: `If-Match` for API-015 and API-017
  concernFlag: z.boolean().nullable(),
  ack: z.strictObject({ state: z.enum(ACK_STATE), dueOn: BusinessDate.nullable(), acknowledgedAt: Instant.nullable() }),
  firstSubmittedAt: Instant.nullable(),
};

/** 08 §6.5's `metadata` view: HR admin on a check-in (M). */
export const RecordMetadata = z.strictObject({ view: z.literal('metadata'), ...RecordMetadataShape });

/**
 * 08 §6.5's `full` view: the author and the subject. `current` is the current version (null before the first
 * submission). `draft` is the author's alone (AZ-55 a). `carriedActionItems` are the subject's open items from
 * earlier check-ins, which the author's draft keeps open, closes or drops (T5); empty for anyone else. `form` is the
 * record's form in its programme version, so the screen can label the answers.
 */
export const RecordFull = z.strictObject({
  view: z.literal('full'),
  ...RecordMetadataShape,
  form: Form,
  current: z.strictObject({ seq: z.int().min(1), answers: z.array(Answer), actionItems: z.array(ActionItem) }).nullable(),
  draft: DraftShape.extend({ savedAt: Instant }).nullable(),
  carriedActionItems: z.array(ActionItem),
  ackNote: z.string().nullable(), // the subject's note (D83)
  versions: z.array(VersionSummary),
  visibleTo: VisibleTo,
});
export type RecordFull = z.infer<typeof RecordFull>;

/** API-014's answer, serialised through the view the policy chose (LL-28). Not `Record`, which is TypeScript's. */
export const RecordView = z.discriminatedUnion('view', [RecordFull, RecordMetadata]);
export type RecordView = z.infer<typeof RecordView>;

const RecordParams = z.strictObject({ id: Id });

export const RECORD_ENDPOINTS = {
  'API-010': { id: 'API-010', method: 'PATCH', path: '/api/v1/me/action-items/:id', params: z.strictObject({ id: Id }), body: ActionItemDoneBody, response: ActionItem },
  // A company rating's start answers with an Outcome; that view arrives with WI-LL-29.
  'API-012': { id: 'API-012', method: 'POST', path: '/api/v1/assignments/:id/start', params: z.strictObject({ id: Id }), body: EmptyBody, response: RecordFull },
  'API-014': { id: 'API-014', method: 'GET', path: '/api/v1/records/:id', params: RecordParams, response: RecordView },
  'API-015': { id: 'API-015', method: 'PUT', path: '/api/v1/records/:id/draft', params: RecordParams, body: DraftBody, response: DraftSaved, ifMatch: 'required' },
  'API-016': { id: 'API-016', method: 'DELETE', path: '/api/v1/records/:id/draft', params: RecordParams, response: 'no_content' },
  'API-017': { id: 'API-017', method: 'POST', path: '/api/v1/records/:id/submit', params: RecordParams, body: SubmitBody, response: RecordFull, ifMatch: 'required' },
  'API-018': { id: 'API-018', method: 'POST', path: '/api/v1/records/:id/amend', params: RecordParams, body: AmendBody, response: RecordFull },
  'API-019': { id: 'API-019', method: 'POST', path: '/api/v1/records/:id/acknowledge', params: RecordParams, body: AcknowledgeBody, response: RecordFull },
  'API-020': {
    id: 'API-020',
    method: 'GET',
    path: '/api/v1/records/:id/versions/:seq',
    params: z.strictObject({ id: Id, seq: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number) }),
    response: RecordVersion,
  },
} as const satisfies Record<string, Endpoint>;
