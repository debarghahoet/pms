import { describe, expect, it } from 'vitest';
import { AcknowledgeBody, ActionItemDoneBody, AmendBody, DraftBody, RECORD_ENDPOINTS, RecordFull, RecordMetadata, RecordView, SubmitBody } from './records.ts';

const RECORD = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const SUBJECT = '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f';
const MANAGER = '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const ITEM = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const PROGRAMME = '0f1e2d3c-4b5a-4968-8776-655443322110';
const CYCLE = '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091';
const ASSIGNMENT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const EARLIER = '8e9f0a1b-2c3d-4e5f-a6b7-c8d9e0f1a2b3';

/** Tech's monthly check-in, as the seed writes it: the date held, pointers, the concern flag and action items. */
const draft = {
  recordOn: '2027-01-05',
  answers: [
    { type: 'date', questionId: 'conversation_date', value: '2027-01-05' },
    { type: 'pointers', questionId: 'pointers', value: ['Delivered the planned work for the month.', 'Next month, focus on test coverage.'] },
    { type: 'concern_flag', questionId: 'concern_flag', value: false },
  ],
  actionItems: [
    { id: ITEM, text: 'Finish the onboarding guide for the team', owner: 'self', state: 'done' }, // carried forward, closed
    { text: 'Pair with a senior colleague on the data migration', owner: 'manager', dueOn: '2027-01-26', state: 'open' }, // new
  ],
};

describe('a check-in draft and its submission (API-015, API-017)', () => {
  it("takes the form's answers by question id, and the action items carried forward or new", () => {
    expect(DraftBody.safeParse(draft).success).toBe(true);
    expect(SubmitBody).toBe(DraftBody);
  });

  it('refuses a question answered twice, or an item listed twice, at its own path', () => {
    const twice = DraftBody.safeParse({ ...draft, answers: [...draft.answers, draft.answers[1]] });
    expect(twice.error?.issues.map((i) => i.path)).toEqual([['answers']]);
    const item = draft.actionItems[0];
    const items = DraftBody.safeParse({ ...draft, actionItems: [item, item] });
    expect(items.error?.issues.map((i) => i.path)).toEqual([['actionItems']]);
  });

  it('refuses links that are not https, answers of no known type, and an action item without text', () => {
    const link = (value: string) => ({ ...draft, answers: [{ type: 'links', questionId: 'evidence', value: [value] }] });
    expect(DraftBody.safeParse(link('https://example.test/design')).success).toBe(true);
    expect(DraftBody.safeParse(link('http://example.test/design')).success).toBe(false);
    expect(DraftBody.safeParse({ ...draft, answers: [{ type: 'action_items', questionId: 'action_items', value: [] }] }).success).toBe(false);
    expect(DraftBody.safeParse({ ...draft, actionItems: [{ text: '', owner: 'self', state: 'open' }] }).success).toBe(false);
  });
});

describe('amend, acknowledge and own action items (API-018, API-019, API-010)', () => {
  it('amends with a reason from 08 §7.4', () => {
    expect(AmendBody.safeParse({ ...draft, reasonCode: 'added_detail' }).success).toBe(true);
    expect(AmendBody.safeParse({ ...draft, reasonCode: 'typo' }).success).toBe(false);
    expect(AmendBody.safeParse(draft).success).toBe(false);
  });

  it('acknowledges with an optional note of up to 1000 characters (CFG-100)', () => {
    expect(AcknowledgeBody.safeParse({}).success).toBe(true);
    expect(AcknowledgeBody.safeParse({ note: 'Thanks, agreed on the actions.' }).success).toBe(true);
    expect(AcknowledgeBody.safeParse({ note: 'x'.repeat(1001) }).success).toBe(false);
    expect(AcknowledgeBody.safeParse({ note: '   ' }).success).toBe(false);
  });

  it('lets the subject only close their own item', () => {
    expect(ActionItemDoneBody.safeParse({ state: 'done' }).success).toBe(true);
    expect(ActionItemDoneBody.safeParse({ state: 'dropped' }).success).toBe(false);
  });
});

describe('the record views (API-014)', () => {
  const metadata = {
    id: RECORD,
    kind: 'checkin',
    state: 'submitted',
    programme: { id: PROGRAMME, title: 'Tech growth check-ins' },
    cycleId: null,
    assignmentId: null,
    componentKey: 'monthly_checkin',
    subject: { id: SUBJECT, displayName: 'Engineer C' },
    author: { id: MANAGER, displayName: 'Manager B' },
    onBehalfOf: null,
    recordOn: '2027-01-05',
    currentSeq: 1,
    version: 2,
    concernFlag: false,
    ack: { state: 'awaiting', dueOn: '2027-01-12', acknowledgedAt: null },
    firstSubmittedAt: '2027-01-05T11:00:00.000Z',
  };
  const form = {
    key: 'monthly_checkin_form',
    title: 'Monthly check-in',
    questions: [
      { type: 'date', id: 'conversation_date', label: 'Date of the conversation', required: true },
      { type: 'pointers', id: 'pointers', label: 'Pointers', min: 2, max: 3, maxChars: 280 },
      { type: 'concern_flag', id: 'concern_flag', label: 'Is anything off track?', noteMaxChars: 200 },
      { type: 'action_items', id: 'action_items', label: 'Action items', carryForward: true, maxItems: 6 },
    ],
  };
  const full = {
    ...metadata,
    view: 'full',
    form,
    current: { seq: 1, answers: draft.answers, actionItems: [] },
    draft: null,
    carriedActionItems: [],
    ackNote: null,
    versions: [{ seq: 1, submittedAt: '2027-01-05T11:00:00.000Z', submittedBy: metadata.author, onBehalfOf: null, amendReasonCode: null }],
    visibleTo: [
      { relation: 'subject', person: metadata.subject, until: null, department: null },
      { relation: 'author', person: metadata.author, until: null, department: null },
    ],
  };

  it("gives the author and the subject the full view, with the record's form", () => {
    expect(RecordFull.safeParse(full).success).toBe(true);
    expect(RecordView.safeParse(full).success).toBe(true);
  });

  it('gives others metadata only: a content field cannot leak through it (LL-28)', () => {
    expect(RecordMetadata.safeParse({ ...metadata, view: 'metadata' }).success).toBe(true);
    expect(RecordView.safeParse({ ...metadata, view: 'metadata', current: full.current }).success).toBe(false);
    expect(RecordView.safeParse({ ...metadata, view: 'metadata', ackNote: 'Thanks' }).success).toBe(false);
  });

  it("serves a record just started (API-012), and the seed's draft row, in both views", () => {
    // As the seed writes a draft: no version submitted yet, so no acknowledgement and no concern flag.
    const startedMetadata = {
      ...metadata,
      state: 'draft',
      cycleId: CYCLE,
      assignmentId: ASSIGNMENT,
      currentSeq: 0,
      version: 1,
      concernFlag: null,
      ack: { state: 'none', dueOn: null, acknowledgedAt: null },
      firstSubmittedAt: null,
    };
    const carried = { id: ITEM, text: 'Finish the onboarding guide', owner: 'self', dueOn: null, state: 'open', carriedCount: 1, originRecordId: EARLIER, createdOn: '2026-12-04' };
    const started = {
      ...startedMetadata,
      view: 'full',
      form,
      current: null,
      draft: null,
      carriedActionItems: [carried],
      ackNote: null,
      versions: [],
      visibleTo: [{ relation: 'author', person: metadata.author, until: null, department: null }],
    };
    expect(RECORD_ENDPOINTS['API-012'].response.safeParse(started).success).toBe(true);
    // The seed's draft content, `{conversation_date, pointers}`, holds one pointer: fewer than the form asks for at submit.
    const seedDraft = {
      recordOn: '2027-01-05',
      savedAt: '2027-01-05T08:30:00.000Z',
      answers: [
        { type: 'date', questionId: 'conversation_date', value: '2027-01-05' },
        { type: 'pointers', questionId: 'pointers', value: ['Delivered the planned work for the month.'] },
      ],
      actionItems: [],
    };
    expect(RecordView.safeParse({ ...started, draft: seedDraft }).success).toBe(true);
    expect(RecordMetadata.safeParse({ ...startedMetadata, view: 'metadata' }).success).toBe(true);
  });
});

describe('the check-in routes', () => {
  it('discards a draft with DELETE and no body, answering 204', () => {
    const discard = RECORD_ENDPOINTS['API-016'];
    expect([discard.method, discard.response]).toEqual(['DELETE', 'no_content']);
    expect('body' in discard).toBe(false);
  });

  it('reads a version by its number', () => {
    const params = RECORD_ENDPOINTS['API-020'].params;
    expect(params.parse({ id: RECORD, seq: '2' })).toEqual({ id: RECORD, seq: 2 });
    for (const seq of ['0', '-1', 'one']) expect(params.safeParse({ id: RECORD, seq }).success, seq).toBe(false);
  });
});
