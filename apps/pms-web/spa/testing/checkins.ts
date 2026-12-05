// Test support: a stand-in for AG-06's check-in routes (API-012, API-014 to API-020; 08 §5.4, §7.1, §7.3), with state,
// so a test sees what the real API would do to the next request: the version moves on each write, `If-Match` is
// required where the catalogue marks it (400 without it, 409 when stale), and answers go through the contract's
// schemas. Synthetic people only, named by role. Until AG-06's routes merge, this is what the screens are built on.
//
// What it assumes about AG-06's routes that the contract doesn't say (AG-06 to confirm):
// - API-012 on an assignment already started answers its record, a draft or a submitted one ("replay returns the
//   existing draft", 08 §7.3), whoever's key it carries; a waived one answers 409 CONFLICT_STATE with
//   `details.guard: 'waived'`; a missed one 409 WINDOW_CLOSED.
// - Submit and amend answer the record as the author's `full` view; acknowledge as the subject's.
import {
  AmendBody,
  type ActionItem,
  AcknowledgeBody,
  DraftBody,
  EntityTag,
  IF_MATCH_HEADER,
  type PersonRef,
  RecordFull,
  RecordMetadata,
  type RecordView,
  RecordVersion,
  SubmitBody,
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

export type AssignmentState = 'in_progress' | 'waived' | 'missed';

export interface CheckinWorkerOptions {
  /** Who is signed in: the manager by default. */
  viewer?: PersonRef;
  /** The record as the API holds it, in its author's `full` view. */
  record?: RecordFull;
  assignment?: AssignmentState;
  /** The clock the writes stamp, moving a minute per write. */
  startAt?: string;
  /** Answers to add or override, by "METHOD /path". */
  answers?: Record<string, Answer>;
}

const withTag = (body: unknown, version: number, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ETag: EntityTag.encode(version) } });

/** The fake Worker, signed in as `viewer`, with the record's routes. `state` is what the API holds now. */
export function checkinWorker(options: CheckinWorkerOptions = {}) {
  const viewer = options.viewer ?? PEOPLE.manager;
  const state = {
    record: structuredClone(options.record ?? startedRecord()),
    assignment: options.assignment ?? ('in_progress' as AssignmentState),
    versions: new Map<number, RecordVersion>(),
    clock: Date.parse(options.startAt ?? '2027-02-24T05:12:00.000Z'),
    /** Each write's `If-Match`, in order; null when it had none. */
    ifMatch: [] as Array<string | null>,
  };
  const id = state.record.id;
  const tick = () => {
    state.clock += 60_000;
    return instant(state.clock);
  };

  /** The record as `viewer` may see it (08 §6.5, AZ-55 a): drafts and carried items are the author's alone. */
  const view = (): RecordView => {
    const r = state.record;
    const author = viewer.id === r.author.id || viewer.id === r.onBehalfOf?.id;
    if (author) return r;
    if (viewer.id === r.subject.id) return RecordFull.parse({ ...r, draft: null, carriedActionItems: [] });
    // metadata only (06 §7.1): a non-strict copy of the view's shape drops every content field
    return RecordMetadata.parse({ ...z.object(RecordMetadata.shape).parse({ ...r, view: 'metadata' }) });
  };

  /** 08 §7.1: `If-Match` on API-015 and API-017; 400 without it, 409 with the current state when stale. */
  const checkVersion = (init: RequestInit): Response | null => {
    const tag = new Headers(init.headers).get(IF_MATCH_HEADER);
    state.ifMatch.push(tag);
    if (tag === null) return apiError('VALIDATION_FAILED', 400, { header: IF_MATCH_HEADER });
    const version = EntityTag.safeParse(tag);
    if (!version.success || version.data !== state.record.version) return apiError('CONFLICT_STALE', 409, { current: view() });
    return null;
  };

  const invalid = (issues: unknown) => apiError('VALIDATION_FAILED', 400, { issues });

  /** The items a submission lists: carried ones as chosen, new ones given ids. */
  const listed = (items: z.output<typeof DraftBody>['actionItems'], createdOn: string): ActionItem[] =>
    items.map((input, n) => {
      const known = [...state.record.carriedActionItems, ...(state.record.current?.actionItems ?? [])].find((i) => i.id === input.id);
      if (known) return { ...known, state: input.state };
      return {
        id: `0e1f2a3b-4c5d-4e6f-8a9b-${String(state.versions.size + 1).padStart(4, '0')}${String(n).padStart(8, '0')}`,
        text: input.text,
        owner: input.owner,
        dueOn: input.dueOn ?? null,
        state: input.state,
        carriedCount: 0,
        originRecordId: id,
        createdOn,
      };
    });

  /** B-04 and B-08: a new immutable version, shared again with acknowledgement open (D87). */
  const share = (body: z.output<typeof DraftBody>, reason: RecordVersion['amendReasonCode']) => {
    const r = state.record;
    const at = tick();
    const seq = r.currentSeq + 1;
    const items = listed(body.actionItems, body.recordOn);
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
    [`POST /api/v1/assignments/${IDS.assignment}/start`]: () => {
      if (state.assignment === 'waived') return apiError('CONFLICT_STATE', 409, { guard: 'waived' });
      if (state.assignment === 'missed') return apiError('WINDOW_CLOSED', 409);
      return withTag(view(), state.record.version);
    },
    [`GET /api/v1/records/${id}`]: () => withTag(view(), state.record.version),
    [`PUT /api/v1/records/${id}/draft`]: ({ init, body }) => {
      const refused = checkVersion(init);
      if (refused) return refused;
      const parsed = DraftBody.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      const savedAt = tick();
      state.record = RecordFull.parse({ ...state.record, version: state.record.version + 1, recordOn: parsed.data.recordOn, draft: { ...parsed.data, savedAt } });
      return withTag({ version: state.record.version, savedAt }, state.record.version);
    },
    [`DELETE /api/v1/records/${id}/draft`]: () => {
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      state.record = RecordFull.parse({ ...state.record, state: 'discarded', assignmentId: null, version: state.record.version + 1 });
      return noContent();
    },
    [`POST /api/v1/records/${id}/submit`]: ({ init, body }) => {
      const refused = checkVersion(init);
      if (refused) return refused;
      const parsed = SubmitBody.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      if (state.record.state !== 'draft') return apiError('CONFLICT_STATE', 409, { guard: 'not_draft' });
      const pointers = parsed.data.answers.find((a) => a.type === 'pointers');
      if (pointers?.type === 'pointers' && pointers.value.length < 2) return invalid([{ path: ['answers', 'pointers'] }]);
      share(parsed.data, null);
      return withTag(view(), state.record.version);
    },
    [`POST /api/v1/records/${id}/amend`]: ({ body }) => {
      const parsed = AmendBody.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      if (state.record.state !== 'submitted') return apiError('CONFLICT_STATE', 409, { guard: 'not_submitted' });
      const { recordOn, answers, actionItems, reasonCode } = parsed.data;
      share({ recordOn, answers, actionItems }, reasonCode);
      return withTag(view(), state.record.version);
    },
    [`POST /api/v1/records/${id}/acknowledge`]: ({ body }) => {
      const parsed = AcknowledgeBody.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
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
      const version = state.versions.get(seq);
      return version ? json(version) : apiError('NOT_FOUND', 404);
    };
  }

  const worker = signedIn({ person: { ...viewer, status: 'active' } }, { ...routes, ...options.answers });
  return { ...worker, state };
}

export type CheckinWorker = ReturnType<typeof checkinWorker>;
