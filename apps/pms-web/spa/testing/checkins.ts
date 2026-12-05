// Test support: a stand-in for AG-06's check-in routes (API-012, API-014 to API-020; 08 §5.4, §7.1, §7.3) and My tasks
// (API-007), with state, so a test sees what the real API does to the next request. It follows AG-06's build
// (modules/record since 2d77342, modules/workflow's tasks since 1fc5a5e), which pms-web doesn't serve yet:
// - API-012 starts a pending assignment once. Any other state answers 409 CONFLICT_STATE `not_startable` (started,
//   waived and missed alike), except a repeat with the start's own Idempotency-Key, which answers the record; a
//   pending assignment outside its window answers 409 WINDOW_CLOSED.
// - `If-Match` on API-015 and API-017: 400 VALIDATION_FAILED `{header}` without it, 409 CONFLICT_STALE `{version,
//   state}`, with no content, when stale. Every other write needs an Idempotency-Key; API-015 takes none.
// - Body errors are 400 VALIDATION_FAILED `{fields}`: `recordOn` outside the window's opening and today, more new
//   items than `maxItems`, an amend that adds items. An amend without a reason, or `other` without a note, is 422
//   REASON_REQUIRED; `returned` is refused. An amend keeps the items as the version listed them (B-08).
// - Writes answer the record as their caller's view: the author's `full` after submit and amend, the subject's after
//   acknowledge. API-020 is FORBIDDEN to a metadata reader.
// Synthetic people only, named by role.
import {
  AmendBody,
  type ActionItem,
  AcknowledgeBody,
  DraftBody,
  EntityTag,
  IF_MATCH_HEADER,
  MyTasks,
  type PersonRef,
  RecordFull,
  RecordMetadata,
  type RecordView,
  RecordVersion,
  SubmitBody,
  type Task,
} from '@pms/contracts/api';
import type { Form } from '@pms/contracts/config';
import { z } from 'zod';
import { type Answer, apiError, json, noContent, signedIn } from './fakeWorker.ts';

export const IDS = {
  assignment: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  record: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b',
  programme: '0f1e2d3c-4b5a-4968-8776-655443322110',
  cycle: '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091',
  earlier: '8e9f0a1b-2c3d-4e5f-a6b7-c8d9e0f1a2b3',
  itemQa: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  itemRunbook: '4d5e6f70-8192-4a3b-9c4d-5e6f7a8b9c0d',
} as const;

export const PEOPLE = {
  subject: { id: '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f', displayName: 'Engineer C' },
  manager: { id: '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', displayName: 'Manager B' },
  delegate: { id: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d', displayName: 'Delegate D' },
  departmentHead: { id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f', displayName: 'Department head E' },
} as const satisfies Record<string, PersonRef>;

/** Tech's monthly check-in form, as the seed writes it (08 §4.2; 09 SCR-04). */
export const TECH_FORM: Form = {
  key: 'monthly_checkin_form',
  title: 'Monthly check-in',
  questions: [
    { type: 'date', id: 'conversation_date', label: 'Date held', required: true, defaultToday: true },
    { type: 'pointers', id: 'pointers', label: 'Pointers', min: 2, max: 3, maxChars: 280, copyable: false },
    { type: 'concern_flag', id: 'concern_flag', label: 'Concern raised?', noteMaxChars: 200 },
    { type: 'action_items', id: 'action_items', label: 'Action items', carryForward: true, maxItems: 6 },
  ],
};

/** The open items carried from last month's check-in (09 W-03). */
export const CARRIED: ActionItem[] = [
  {
    id: IDS.itemQa,
    text: 'Pair with QA before release',
    owner: 'self',
    dueOn: '2027-02-26',
    state: 'open',
    carriedCount: 1,
    originRecordId: IDS.earlier,
    createdOn: '2027-01-29',
  },
  {
    id: IDS.itemRunbook,
    text: 'Write the on-call runbook',
    owner: 'self',
    dueOn: null,
    state: 'open',
    carriedCount: 2,
    originRecordId: IDS.earlier,
    createdOn: '2026-12-30',
  },
];

/** API-012's answer for a check-in just started by the manager: no draft yet, two items carried. */
export function startedRecord(overrides: Partial<z.input<typeof RecordFull>> = {}): RecordFull {
  return RecordFull.parse({
    view: 'full',
    id: IDS.record,
    kind: 'checkin',
    state: 'draft',
    programme: { id: IDS.programme, title: 'Tech growth check-ins' },
    cycleId: IDS.cycle,
    assignmentId: IDS.assignment,
    componentKey: 'monthly_checkin',
    subject: PEOPLE.subject,
    author: PEOPLE.manager,
    onBehalfOf: null,
    recordOn: '2027-02-24',
    currentSeq: 0,
    version: 1,
    concernFlag: null,
    ack: { state: 'none', dueOn: null, acknowledgedAt: null },
    firstSubmittedAt: null,
    form: TECH_FORM,
    current: null,
    draft: null,
    carriedActionItems: CARRIED,
    ackNote: null,
    versions: [],
    visibleTo: [
      { relation: 'subject', person: PEOPLE.subject, until: null, department: null },
      { relation: 'manager', person: PEOPLE.manager, until: null, department: null },
    ],
    ...overrides,
  });
}

const POINTERS = ['Shipped the billing retry fix; QA earlier next time', 'Led the design review for exports; clear write-up'];

/** A check-in submitted on Wed 24 Feb 2027 at 16:40 IST, as the manager or the employee reads it. */
export function submittedRecord(overrides: Partial<z.input<typeof RecordFull>> = {}): RecordFull {
  const items: ActionItem[] = [
    { ...CARRIED[0]!, state: 'done' },
    { ...CARRIED[1]!, carriedCount: 3 },
  ];
  return startedRecord({
    state: 'submitted',
    currentSeq: 1,
    version: 4,
    concernFlag: false,
    ack: { state: 'awaiting', dueOn: '2027-03-03', acknowledgedAt: null },
    firstSubmittedAt: '2027-02-24T11:10:00.000Z',
    current: {
      seq: 1,
      answers: [
        { type: 'date', questionId: 'conversation_date', value: '2027-02-24' },
        { type: 'pointers', questionId: 'pointers', value: POINTERS },
        { type: 'concern_flag', questionId: 'concern_flag', value: false },
      ],
      actionItems: items,
    },
    carriedActionItems: [],
    versions: [{ seq: 1, submittedAt: '2027-02-24T11:10:00.000Z', submittedBy: PEOPLE.manager, onBehalfOf: null, amendReasonCode: null }],
    ...overrides,
  });
}

/** An instant as the API writes it, ISO 8601 UTC with milliseconds, without a `Date` (LL-05). */
const isoParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export function instant(ms: number): string {
  const p = Object.fromEntries(isoParts.formatToParts(ms).map((part) => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.${String(ms % 1000).padStart(3, '0')}Z`;
}

export type AssignmentState = 'pending' | 'started' | 'not_startable' | 'window_closed';

export interface CheckinWorkerOptions {
  /** Who is signed in: the manager by default. */
  viewer?: PersonRef;
  /** The record as the API holds it, in its author's `full` view; for a `pending` assignment, the one its start makes. */
  record?: RecordFull;
  /** `started` by default: the record exists. */
  assignment?: AssignmentState;
  /** The window's opening (IST): `recordOn` may not be earlier. */
  windowOpensOn?: string;
  /** The clock the writes stamp, moving a minute per write. */
  startAt?: string;
  /** Tasks in `viewer`'s My tasks besides this check-in's (API-007), as the API sends them. */
  otherTasks?: Task[];
  /** Answers to add or override, by "METHOD /path". */
  answers?: Record<string, Answer>;
}

/** The February 2027 window the assignment is in: due on its last working day, then 5 days' grace (BR-30). */
export const WINDOW = { periodKey: '2027-02', dueOn: '2027-02-26', closesOn: '2027-03-03' } as const;

const withTag = (body: unknown, version: number, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ETag: EntityTag.encode(version), ...headers } });

const IDEMPOTENCY_KEY = 'Idempotency-Key';

/** The fake Worker, signed in as `viewer`, with the record's routes. `state` is what the API holds now. */
export function checkinWorker(options: CheckinWorkerOptions = {}) {
  const viewer = options.viewer ?? PEOPLE.manager;
  const state = {
    record: structuredClone(options.record ?? startedRecord()),
    assignment: options.assignment ?? ('started' as AssignmentState),
    /** The key of the start that made the record: a repeat with it answers the record (08 §7.1). */
    startKey: null as string | null,
    versions: new Map<number, RecordVersion>(),
    clock: Date.parse(options.startAt ?? '2027-02-24T05:12:00.000Z'),
    /** Each write's `If-Match`, in order; null when it had none. */
    ifMatch: [] as Array<string | null>,
  };
  const id = state.record.id;
  const opensOn = options.windowOpensOn ?? '2027-02-01';
  const tick = () => {
    state.clock += 60_000;
    return instant(state.clock);
  };
  const today = () => instant(state.clock + 330 * 60_000).slice(0, 10); // the date in IST

  /** The record as `viewer` may see it (08 §6.5, AZ-55 a): drafts and carried items are the author's alone. */
  const view = (): RecordView => {
    const r = state.record;
    if (viewer.id === r.author.id) return r;
    if (viewer.id === r.subject.id || viewer.id === r.onBehalfOf?.id) return RecordFull.parse({ ...r, draft: null, carriedActionItems: [] });
    // metadata only (06 §7.1): a non-strict copy of the view's shape drops every content field
    return RecordMetadata.parse({ ...z.object(RecordMetadata.shape).parse({ ...r, view: 'metadata' }) });
  };
  const exists = () => state.assignment !== 'pending' && state.assignment !== 'window_closed' && state.record.state !== 'discarded';

  /**
   * API-007 as AG-06's workflow/tasks.ts answers it: the check-in to hold goes to whoever holds the assignment, while
   * it is pending, then to the draft's author while the draft is open; the shared version's acknowledgement goes to
   * its subject until it is given (D88). Earliest due first.
   */
  const tasks = (): Task[] => {
    const r = state.record;
    const own: Task[] = [];
    const open = state.assignment === 'pending' || (state.assignment === 'started' && r.state === 'draft');
    if (open && viewer.id === r.author.id) {
      const pending = state.assignment === 'pending';
      own.push({
        kind: 'hold_checkin',
        state: pending ? 'pending' : 'in_progress',
        assignmentId: IDS.assignment,
        recordId: pending ? null : r.id,
        programme: r.programme,
        cycle: { id: IDS.cycle, periodKey: WINDOW.periodKey },
        subject: r.subject,
        onBehalfOf: r.onBehalfOf,
        dueOn: WINDOW.dueOn,
        closesOn: WINDOW.closesOn,
      });
    }
    if (r.state === 'submitted' && r.ack.state === 'awaiting' && r.ack.dueOn && viewer.id === r.subject.id) {
      own.push({ kind: 'acknowledge_checkin', recordId: r.id, programme: r.programme, recordOn: r.recordOn, dueOn: r.ack.dueOn });
    }
    return [...own, ...(options.otherTasks ?? [])].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  };

  /** 08 §7.1: `If-Match` on API-015 and API-017; 400 without it, 409 with the version and state, no content, when stale. */
  const checkVersion = (init: RequestInit): Response | null => {
    const tag = new Headers(init.headers).get(IF_MATCH_HEADER);
    state.ifMatch.push(tag);
    const version = tag === null ? null : EntityTag.safeParse(tag);
    if (!version?.success) return apiError('VALIDATION_FAILED', 400, { header: IF_MATCH_HEADER });
    if (version.data !== state.record.version) return apiError('CONFLICT_STALE', 409, { version: state.record.version, state: state.record.state });
    return null;
  };
  const keyless = (init: RequestInit) =>
    new Headers(init.headers).get(IDEMPOTENCY_KEY) === null ? apiError('VALIDATION_FAILED', 400, { header: IDEMPOTENCY_KEY }) : null;

  const invalid = (fields: string[]) => apiError('VALIDATION_FAILED', 400, { fields });
  const fieldsOf = (error: z.ZodError) => error.issues.map((issue) => issue.path.join('.'));
  const outOfWindow = (recordOn: string) => recordOn < opensOn || recordOn > today();
  const maxItems = () => state.record.form.questions.find((q) => q.type === 'action_items')?.maxItems ?? 0;
  const tooMany = (items: z.output<typeof DraftBody>['actionItems']) => items.filter((item) => item.id === undefined).length > maxItems();

  /** The items a submission lists: carried ones as chosen, new ones given ids and opened. */
  const listed = (items: z.output<typeof DraftBody>['actionItems'], createdOn: string): ActionItem[] =>
    items.map((input, n) => {
      const known = state.record.carriedActionItems.find((i) => i.id === input.id);
      if (known) return { ...known, state: input.state };
      return {
        id: `0e1f2a3b-4c5d-4e6f-8a9b-${String(state.versions.size + 1).padStart(4, '0')}${String(n).padStart(8, '0')}`,
        text: input.text,
        owner: input.owner,
        dueOn: input.dueOn ?? null,
        state: 'open',
        carriedCount: 0,
        originRecordId: id,
        createdOn,
      };
    });

  /** B-04 and B-08: a new immutable version, shared again with acknowledgement open (D87). */
  const share = (body: Pick<z.output<typeof DraftBody>, 'recordOn' | 'answers'>, items: ActionItem[], reason: RecordVersion['amendReasonCode']) => {
    const r = state.record;
    const at = tick();
    const seq = r.currentSeq + 1;
    const concern = body.answers.find((a) => a.type === 'concern_flag');
    const summary = { seq, submittedAt: at, submittedBy: r.author, onBehalfOf: r.onBehalfOf, amendReasonCode: reason };
    state.versions.set(seq, RecordVersion.parse({ ...summary, recordId: id, recordOn: body.recordOn, answers: body.answers, actionItems: items }));
    state.record = RecordFull.parse({
      ...r,
      state: 'submitted',
      currentSeq: seq,
      version: r.version + 1,
      recordOn: body.recordOn,
      concernFlag: concern?.type === 'concern_flag' ? concern.value : null,
      ack: { state: 'awaiting', dueOn: '2027-03-03', acknowledgedAt: null },
      firstSubmittedAt: r.firstSubmittedAt ?? at,
      current: { seq, answers: body.answers, actionItems: items },
      draft: null,
      carriedActionItems: [],
      versions: [...r.versions, summary],
    });
  };

  // the submitted version 1 of a record that starts submitted
  if (state.record.current) {
    const { current, versions } = state.record;
    for (const summary of versions) {
      state.versions.set(summary.seq, RecordVersion.parse({ ...summary, recordId: id, recordOn: state.record.recordOn, answers: current.answers, actionItems: current.actionItems }));
    }
  }

  const routes: Record<string, Answer> = {
    'GET /api/v1/me/tasks': () => json(MyTasks.parse({ tasks: tasks() })),
    [`POST /api/v1/assignments/${IDS.assignment}/start`]: ({ init }) => {
      const refused = keyless(init);
      if (refused) return refused;
      const key = new Headers(init.headers).get(IDEMPOTENCY_KEY);
      if (state.assignment === 'started' && key === state.startKey) return withTag(view(), state.record.version, { 'Idempotency-Replayed': 'true' });
      if (state.assignment === 'window_closed') return apiError('WINDOW_CLOSED', 409);
      if (state.assignment !== 'pending') return apiError('CONFLICT_STATE', 409, { guard: 'not_startable' });
      state.assignment = 'started';
      state.startKey = key;
      return withTag(view(), state.record.version);
    },
    [`GET /api/v1/records/${id}`]: () => (exists() ? withTag(view(), state.record.version) : apiError('NOT_FOUND', 404)),
    [`PUT /api/v1/records/${id}/draft`]: ({ init, body }) => {
      const refused = checkVersion(init);
      if (refused) return refused;
      const parsed = DraftBody.safeParse(body);
      if (!parsed.success) return invalid(fieldsOf(parsed.error));
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      if (outOfWindow(parsed.data.recordOn)) return invalid(['recordOn']);
      if (tooMany(parsed.data.actionItems)) return invalid(['actionItems']);
      const savedAt = tick();
      state.record = RecordFull.parse({ ...state.record, version: state.record.version + 1, recordOn: parsed.data.recordOn, draft: { ...parsed.data, savedAt } });
      return withTag({ version: state.record.version, savedAt }, state.record.version);
    },
    [`DELETE /api/v1/records/${id}/draft`]: ({ init }) => {
      const refused = keyless(init);
      if (refused) return refused;
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      state.record = RecordFull.parse({ ...state.record, state: 'discarded', assignmentId: null, version: state.record.version + 1 });
      state.assignment = 'pending';
      return noContent();
    },
    [`POST /api/v1/records/${id}/submit`]: ({ init, body }) => {
      const refused = keyless(init) ?? checkVersion(init);
      if (refused) return refused;
      const parsed = SubmitBody.safeParse(body);
      if (!parsed.success) return invalid(fieldsOf(parsed.error));
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      if (outOfWindow(parsed.data.recordOn)) return invalid(['recordOn']);
      const pointers = parsed.data.answers.findIndex((a) => a.type === 'pointers' && a.value.length < 2);
      if (pointers >= 0) return invalid([`answers.${pointers}.value`]);
      if (tooMany(parsed.data.actionItems)) return invalid(['actionItems']);
      const { actionItems, ...content } = parsed.data;
      share(content, listed(actionItems, content.recordOn), null);
      return withTag(view(), state.record.version);
    },
    [`POST /api/v1/records/${id}/amend`]: ({ init, body }) => {
      const refused = keyless(init);
      if (refused) return refused;
      const reason = body as { reasonCode?: unknown; reasonNote?: unknown } | null;
      if (reason?.reasonCode === undefined) return apiError('REASON_REQUIRED', 422, { fields: ['reasonCode'] });
      if (reason.reasonCode === 'other' && (typeof reason.reasonNote !== 'string' || reason.reasonNote.trim() === '')) {
        return apiError('REASON_REQUIRED', 422, { fields: ['reasonNote'] });
      }
      const parsed = AmendBody.safeParse(body);
      if (!parsed.success) return invalid(fieldsOf(parsed.error));
      if (parsed.data.reasonCode === 'returned') return invalid(['reasonCode']);
      if (state.record.state !== 'submitted') return apiError('CONFLICT_STATE', 409, { guard: 'not_amendable' });
      const current = state.record.current?.actionItems ?? [];
      const adds = parsed.data.actionItems.findIndex((item) => !current.some((known) => known.id === item.id));
      if (adds >= 0) return invalid([`actionItems.${adds}`]);
      if (outOfWindow(parsed.data.recordOn)) return invalid(['recordOn']);
      const { recordOn, answers, reasonCode } = parsed.data;
      share({ recordOn, answers }, current, reasonCode); // the items stay as the version listed them (B-08)
      return withTag(view(), state.record.version);
    },
    [`POST /api/v1/records/${id}/acknowledge`]: ({ init, body }) => {
      const refused = keyless(init);
      if (refused) return refused;
      const parsed = AcknowledgeBody.safeParse(body);
      if (!parsed.success) return invalid(fieldsOf(parsed.error));
      if (viewer.id !== state.record.subject.id) return apiError('FORBIDDEN', 403);
      if (state.record.ack.state !== 'awaiting') return apiError('CONFLICT_STATE', 409, { guard: 'not_awaiting' });
      state.record = RecordFull.parse({
        ...state.record,
        version: state.record.version + 1,
        ack: { ...state.record.ack, state: 'acknowledged', acknowledgedAt: tick() },
        ackNote: parsed.data.note ?? null,
      });
      return withTag(view(), state.record.version);
    },
  };
  for (const seq of [1, 2, 3, 4]) {
    routes[`GET /api/v1/records/${id}/versions/${seq}`] = () => {
      if (view().view !== 'full') return apiError('FORBIDDEN', 403);
      const version = state.versions.get(seq);
      return version ? json(version) : apiError('NOT_FOUND', 404);
    };
  }

  const worker = signedIn({ person: { ...viewer, status: 'active' } }, { ...routes, ...options.answers });
  return { ...worker, state };
}

export type CheckinWorker = ReturnType<typeof checkinWorker>;
