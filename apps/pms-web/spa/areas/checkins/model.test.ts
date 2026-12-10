// The editor's model: which fields a form gives, the values a draft starts from, the bodies the writes send, and the
// checks before a submit (09 SCR-04, §9.5; 08 §7.4).
import { AmendBody, DraftBody, type RecordFull } from '@pms/contracts/api';
import type { Form } from '@pms/contracts/config';
import { describe, expect, it } from 'vitest';
import { CARRIED, IDS, PEOPLE, TECH_FORM, startedRecord, submittedRecord } from '../../testing/checkins.ts';
import { MESSAGES } from './copy.ts';
import {
  type CheckinValues,
  FIELD_IDS,
  UnsupportedFormError,
  amendBody,
  amendValues,
  contentBody,
  draftValues,
  editorModel,
  validate,
  validateAmend,
  visibleToText,
} from './model.ts';

const model = editorModel(TECH_FORM);
const TODAY = '2027-02-24';

const fresh = (record: RecordFull = startedRecord()) => draftValues(model, record, TODAY);
const withPointers = (values: CheckinValues, pointers: string[]): CheckinValues => ({ ...values, pointers: { pointers } });

describe("a form's fields (09 SCR-04)", () => {
  it("puts the date first, then the content, the action items and the concern, whatever the form's order", () => {
    expect(model.date?.id).toBe('conversation_date');
    expect(model.content.map((q) => q.id)).toEqual(['pointers']);
    expect(model.actionItems?.id).toBe('action_items');
    expect(model.concern?.id).toBe('concern_flag');
  });

  it('refuses a form with a question it would have to leave out', () => {
    const rating: Form = { ...TECH_FORM, questions: [...TECH_FORM.questions, { type: 'rating', id: 'quarter', label: 'Rating', scale: 'four_point', required: true }] };
    expect(() => editorModel(rating)).toThrow(UnsupportedFormError);
    const twoDates: Form = { ...TECH_FORM, questions: [TECH_FORM.questions[0]!, TECH_FORM.questions[0]!] };
    expect(() => editorModel(twoDates)).toThrow(UnsupportedFormError);
  });
});

describe("a draft's starting values (09 §4.2 step 2)", () => {
  it('starts on today, with empty pointers, no concern and every carried item kept open', () => {
    expect(fresh()).toEqual({
      recordOn: TODAY,
      pointers: { pointers: ['', '', ''] },
      texts: {},
      concern: { raised: false, note: '' },
      existing: CARRIED.map((item) => ({ item, state: 'open' })),
      added: [],
    });
  });

  it('starts from the saved draft: its date, its pointers, its concern, its choices and its new items', () => {
    const record = startedRecord({
      draft: {
        recordOn: '2027-02-22',
        savedAt: '2027-02-24T04:00:00.000Z',
        answers: [
          { type: 'date', questionId: 'conversation_date', value: '2027-02-22' },
          { type: 'pointers', questionId: 'pointers', value: ['One thing'] },
          { type: 'concern_flag', questionId: 'concern_flag', value: true, note: 'Tests before merging, by March' },
        ],
        actionItems: [
          { id: IDS.itemQa, text: CARRIED[0]!.text, owner: 'self', state: 'done' },
          { text: 'Book the design review', owner: 'manager', dueOn: '2027-03-05', state: 'open' },
        ],
      },
    });
    const values = fresh(record);
    expect(values.recordOn).toBe('2027-02-22');
    expect(values.pointers).toEqual({ pointers: ['One thing', '', ''] });
    expect(values.concern).toEqual({ raised: true, note: 'Tests before merging, by March' });
    expect(values.existing.map((e) => e.state)).toEqual(['done', 'open']);
    expect(values.added).toEqual([{ key: 'saved-0', text: 'Book the design review', owner: 'manager', dueOn: '2027-03-05' }]);
  });

  it('starts an amend from the current version, with each item as it is now', () => {
    const values = amendValues(model, submittedRecord());
    expect(values.recordOn).toBe('2027-02-24');
    expect(values.pointers.pointers).toHaveLength(3);
    expect(values.existing.map((e) => e.state)).toEqual(['done', 'open']);
  });
});

describe('the bodies (08 §7.4)', () => {
  const filled = (): CheckinValues => ({
    ...withPointers(fresh(), ['  First thing  ', '', 'Second thing']),
    added: [
      { key: 'a', text: 'Book the design review', owner: 'manager', dueOn: '' },
      { key: 'b', text: '   ', owner: 'self', dueOn: '2027-03-05' },
    ],
  });

  it('writes the date held to recordOn and to the form\'s date answer, from one field', () => {
    const body = contentBody(model, filled());
    expect(body.recordOn).toBe(TODAY);
    expect(body.answers[0]).toEqual({ type: 'date', questionId: 'conversation_date', value: TODAY });
  });

  it('leaves out blank pointers, blank new items and empty optionals, and is what the contract takes', () => {
    const body = contentBody(model, filled());
    expect(body.answers).toEqual([
      { type: 'date', questionId: 'conversation_date', value: TODAY },
      { type: 'pointers', questionId: 'pointers', value: ['First thing', 'Second thing'] },
      { type: 'concern_flag', questionId: 'concern_flag', value: false },
    ]);
    expect(body.actionItems).toEqual([
      { id: IDS.itemQa, text: CARRIED[0]!.text, owner: 'self', dueOn: '2027-02-26', state: 'open' },
      { id: IDS.itemRunbook, text: CARRIED[1]!.text, owner: 'self', state: 'open' },
      { text: 'Book the design review', owner: 'manager', state: 'open' },
    ]);
    expect(DraftBody.safeParse(body).success).toBe(true);
  });

  it('sends the concern note only while Yes is chosen, though the page keeps it', () => {
    const values = { ...filled(), concern: { raised: false, note: 'Kept for later' } };
    expect(contentBody(model, values).answers.at(-1)).toEqual({ type: 'concern_flag', questionId: 'concern_flag', value: false });
    const raised = contentBody(model, { ...values, concern: { raised: true, note: ' Kept for later ' } });
    expect(raised.answers.at(-1)).toEqual({ type: 'concern_flag', questionId: 'concern_flag', value: true, note: 'Kept for later' });
  });

  it('adds the reason to an amend, and its note only when written', () => {
    const body = amendBody(model, filled(), { code: 'correction', note: '' });
    expect(body).toMatchObject({ reasonCode: 'correction' });
    expect(body).not.toHaveProperty('reasonNote');
    expect(AmendBody.safeParse(amendBody(model, filled(), { code: 'other', note: 'Wrong date' })).success).toBe(true);
  });
});

describe("the checks before a submit, with 09 §9.5's words", () => {
  const pointer = (n: number) => FIELD_IDS.pointer('pointers', n);

  it('passes a complete check-in', () => {
    expect(validate(model, withPointers(fresh(), ['One', 'Two', '']), TODAY)).toEqual([]);
  });

  it('asks for the minimum of pointers at the first empty one', () => {
    expect(validate(model, withPointers(fresh(), ['One', '', '']), TODAY)).toEqual([
      { fieldId: pointer(1), message: MESSAGES.pointersMin(2) },
    ]);
    expect(validate(model, fresh(), TODAY)).toEqual([{ fieldId: pointer(0), message: MESSAGES.pointersMin(2) }]);
  });

  it('counts characters, not code units, against the limit', () => {
    const emoji = '🙂'.repeat(280); // 560 code units, 280 characters
    expect(validate(model, withPointers(fresh(), [emoji, 'Two', '']), TODAY)).toEqual([]);
    expect(validate(model, withPointers(fresh(), [`${emoji}!`, 'Two', '']), TODAY)).toEqual([
      { fieldId: pointer(0), message: MESSAGES.pointerLong(280) },
    ]);
  });

  it('wants a date that is a real day and not later than today (IST)', () => {
    const ok = withPointers(fresh(), ['One', 'Two', '']);
    expect(validate(model, { ...ok, recordOn: '' }, TODAY)).toEqual([{ fieldId: FIELD_IDS.date, message: MESSAGES.dateMissing }]);
    expect(validate(model, { ...ok, recordOn: '2027-02-25' }, TODAY)).toEqual([{ fieldId: FIELD_IDS.date, message: MESSAGES.dateFuture }]);
  });

  it('wants what needs to change once a concern is raised, within its limit', () => {
    const ok = withPointers(fresh(), ['One', 'Two', '']);
    const note = FIELD_IDS.concernNote('concern_flag');
    expect(validate(model, { ...ok, concern: { raised: true, note: '  ' } }, TODAY)).toEqual([{ fieldId: note, message: MESSAGES.concernMissing }]);
    expect(validate(model, { ...ok, concern: { raised: true, note: 'x'.repeat(201) } }, TODAY)).toEqual([
      { fieldId: note, message: MESSAGES.concernLong(200) },
    ]);
    expect(validate(model, { ...ok, concern: { raised: false, note: 'x'.repeat(201) } }, TODAY)).toEqual([]);
  });

  it('lists problems in page order, and an amend asks for its reason last', () => {
    const values = { ...fresh(), recordOn: '2027-03-01', concern: { raised: true, note: '' } };
    const errors = validateAmend(model, values, { code: null, note: '' }, TODAY);
    expect(errors.map((e) => e.fieldId)).toEqual([FIELD_IDS.date, pointer(0), FIELD_IDS.concernNote('concern_flag'), FIELD_IDS.reason]);
  });

  it('asks for the note with "Another reason" (API-018 REASON_REQUIRED), and holds new items to SCR-04\'s 200', () => {
    const ok = withPointers(fresh(), ['One', 'Two', '']);
    expect(validateAmend(model, ok, { code: 'other', note: ' ' }, TODAY)).toEqual([{ fieldId: FIELD_IDS.reasonNote, message: MESSAGES.reasonMissing }]);
    expect(validateAmend(model, ok, { code: 'correction', note: '' }, TODAY)).toEqual([]);
    const added = { ...ok, added: [{ key: 'k', text: 'x'.repeat(201), owner: 'self' as const, dueOn: '' }] };
    expect(validate(model, added, TODAY)).toEqual([{ fieldId: FIELD_IDS.added('k'), message: MESSAGES.itemLong(200) }]);
  });
});

describe('the "Visible to" line (09 §3.6)', () => {
  const entries = [
    { relation: 'subject', person: PEOPLE.subject, until: null, department: null },
    { relation: 'manager', person: PEOPLE.manager, until: null, department: null },
    { relation: 'delegate', person: PEOPLE.delegate, until: '2027-03-31', department: null },
    { relation: 'department_head', person: PEOPLE.departmentHead, until: null, department: { id: IDS.programme, name: 'Tech' } },
  ] as const;

  it("names the API's people with their relations, the employee's own view starting with you, in sentences", () => {
    expect(visibleToText([...entries], PEOPLE.subject.id, PEOPLE.subject)).toBe(
      'Seen by you, Manager B (manager), Delegate D (delegate until Wed 31 Mar 2027) and Department head E (Tech department head). ' +
        'Future managers see only the shared notes and released outcomes. ' +
        'HR sees it only through an open case, and you would be told. ' +
        "System admins can't see it.",
    );
  });

  it('puts the manager first as you, and names the employee who would be told', () => {
    const text = visibleToText([...entries], PEOPLE.manager.id, PEOPLE.subject);
    expect(text.startsWith('Seen by you, Engineer C, ')).toBe(true);
    expect(text).toContain('HR sees it only through an open case, and Engineer C would be told.');
  });

  it('reads as plain sentences: no label, no dots between clauses, no "Not visible to"', () => {
    const text = visibleToText([...entries], PEOPLE.subject.id, PEOPLE.subject);
    expect(text).not.toMatch(/Visible to|·|Not visible/);
  });

  it('joins two people with "and", and says only the clauses when the API names nobody', () => {
    const two = [entries[0], entries[1]] as const;
    expect(visibleToText([...two], PEOPLE.subject.id, PEOPLE.subject).startsWith('Seen by you and Manager B (manager). ')).toBe(true);
    expect(visibleToText([], PEOPLE.subject.id, PEOPLE.subject).startsWith('Future managers see only')).toBe(true);
  });
});
