// Check-ins end to end on the seed (WI-LL-15; 08 §5.4): the proof of concept's loop, who reads what, and each
// batch's rules. The tests in a file share one database and run in order.
import { ActionItem, type AmendBody, type DraftBody, RecordFull, RecordVersion, RecordView } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { seedTestDatabase } from '../../db/seed/testkit.ts';
import {
  acknowledgeRecord,
  amendRecord,
  discardDraft,
  markItemDone,
  readRecord,
  readVersion,
  type RecordActor,
  saveDraft,
  startCheckin,
  submitRecord,
} from './service.ts';
import { all, answers, assignmentFor, context, key, NOW, one, person } from './test/kit.ts';

let manager: RecordActor; // Tech Manager A
let engineer: RecordActor; // Tech Engineer 07, Tech Manager A's report
let head: RecordActor; // Tech Head: department head, skip-level and programme owner
let hrAdmin: RecordActor;
let systemAdmin: RecordActor; // also Tech Manager A's report, so a peer of the engineer

beforeAll(async () => {
  await seedTestDatabase(env.DB);
  manager = await person('SYN-T002');
  engineer = await person('SYN-T107');
  head = await person('SYN-T001');
  hrAdmin = await person('SYN-H002');
  systemAdmin = await person('SYN-T007');
});

const full = (v: RecordView) => {
  if (v.view !== 'full') throw new Error(`expected the full view, got ${v.view}`);
  return RecordFull.parse(v);
};

describe("the proof of concept: Tech Manager A's December check-in with Tech Engineer 07", () => {
  let recordId: string;

  it('starts from the pending assignment: a draft only its author sees, with the line of who will see it', async () => {
    const assignment = await assignmentFor(engineer, '2026-12');
    const out = await startCheckin(await context(manager), assignment.id, key());
    const view = full(out.value);
    recordId = view.id;
    expect(out.replayed).toBe(false);
    expect(view).toMatchObject({ state: 'draft', version: 1, currentSeq: 0, recordOn: '2026-12-02', draft: null, current: null, versions: [] });
    expect(view.author.id).toBe(manager.personId);
    expect(view.ack).toEqual({ state: 'none', dueOn: null, acknowledgedAt: null });
    expect(view.form.key).toBe('monthly_checkin_form');
    expect(view.visibleTo.map((v) => [v.relation, v.person.id])).toEqual([
      ['subject', engineer.personId],
      ['manager', manager.personId],
      ['department_head', head.personId],
    ]);
    expect(view.visibleTo[2]?.department?.name).toMatch(/./);
    const a = await one<{ state: string; record_id: string }>('SELECT state, record_id FROM assignment WHERE id = ?', assignment.id);
    expect(a).toEqual({ state: 'in_progress', record_id: recordId });
    expect(await all('SELECT event FROM assignment_event WHERE assignment_id = ? ORDER BY occurred_at', assignment.id)).toContainEqual({ event: 'started' });
  });

  it('saves the draft under If-Match, and gives it back to its author', async () => {
    const saved = await saveDraft(await context(manager), recordId, 1, { recordOn: '2026-12-02', answers: answers('2026-12-02').slice(0, 2), actionItems: [] });
    expect(saved).toEqual({ version: 2, savedAt: NOW });
    const view = full(await readRecord(await context(manager), recordId));
    expect(view.version).toBe(2);
    expect(view.draft).toEqual({ recordOn: '2026-12-02', answers: answers('2026-12-02').slice(0, 2), actionItems: [], savedAt: NOW });
  });

  it('shows the engineer only that a check-in is in progress', async () => {
    const view = RecordView.parse(await readRecord(await context(engineer), recordId));
    expect(view.view).toBe('metadata');
    expect(view).not.toHaveProperty('draft');
  });

  it('submits: one version, acknowledgement due in 7 days, the assignment done and the employee told', async () => {
    const newItem = { text: 'Write up the design notes before the next sprint starts', owner: 'self' as const, dueOn: '2026-12-23', state: 'open' as const };
    const out = await submitRecord(await context(manager), recordId, 2, { recordOn: '2026-12-02', answers: answers('2026-12-02'), actionItems: [newItem] }, key());
    const view = full(out.value);
    expect(view).toMatchObject({ state: 'submitted', currentSeq: 1, version: 3, concernFlag: false, draft: null, firstSubmittedAt: NOW });
    expect(view.ack).toEqual({ state: 'awaiting', dueOn: '2026-12-09', acknowledgedAt: null });
    expect(view.current?.answers).toEqual(answers('2026-12-02'));
    expect(view.current?.actionItems).toMatchObject([{ text: newItem.text, owner: 'self', dueOn: '2026-12-23', state: 'open', carriedCount: 0, originRecordId: recordId }]);
    expect(view.versions).toMatchObject([{ seq: 1, submittedAt: NOW, submittedBy: { id: manager.personId }, onBehalfOf: null, amendReasonCode: null }]);
    const row = await one<{ draft_ct: string | null; state: string }>('SELECT draft_ct, state FROM record WHERE id = ?', recordId);
    expect(row).toEqual({ draft_ct: null, state: 'submitted' });
    expect(await one('SELECT state FROM assignment WHERE record_id = ?', recordId)).toEqual({ state: 'submitted' });
    expect(await one('SELECT action_items_open FROM record_version WHERE record_id = ?', recordId)).toEqual({ action_items_open: 1 });
    const note = await one<{ template_key: string; recipient_person_id: string; params_json: string }>(
      'SELECT template_key, recipient_person_id, params_json FROM notification WHERE natural_key = ?',
      `shared:${recordId}:1:${engineer.personId}`,
    );
    expect(note.template_key).toBe('NTF-03');
    expect(note.recipient_person_id).toBe(engineer.personId);
    expect(JSON.parse(note.params_json)).toEqual({ recordType: 'checkin', dueDate: '2026-12-09', link: `/records/${recordId}` });
  });

  it('lets the engineer read it and acknowledge it with a note', async () => {
    const view = full(await readRecord(await context(engineer), recordId));
    expect(view.current?.answers).toEqual(answers('2026-12-02'));
    const out = await acknowledgeRecord(await context(engineer), recordId, { note: 'Thanks, agreed on the actions.' }, key());
    const acked = full(out.value);
    expect(acked.ack).toEqual({ state: 'acknowledged', dueOn: '2026-12-09', acknowledgedAt: NOW });
    expect(acked.ackNote).toBe('Thanks, agreed on the actions.');
    expect(await one('SELECT target_seq, late FROM acknowledgement WHERE target_id = ?', recordId)).toEqual({ target_seq: 1, late: 0 });
  });

  it('serves the version, content and all', async () => {
    const v = RecordVersion.parse(await readVersion(await context(engineer), recordId, 1));
    expect(v).toMatchObject({ seq: 1, recordId, recordOn: '2026-12-02', answers: answers('2026-12-02') });
    expect(v.actionItems).toHaveLength(1);
    await expect(readVersion(await context(engineer), recordId, 2)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('audits each step once, and each reader once a day (D71)', async () => {
    const actions = await all<{ action: string; n: number }>(
      `SELECT action, count(*) AS n FROM audit_event WHERE resource_ids_json = ? GROUP BY action ORDER BY action`,
      JSON.stringify([recordId]),
    );
    expect(actions).toEqual([
      { action: 'checkin.acknowledge', n: 1 },
      { action: 'checkin.start', n: 1 },
      { action: 'checkin.submit', n: 1 },
      { action: 'checkin.view', n: 2 }, // the manager's, then the engineer's (the version read is the same day's)
    ]);
  });
});

describe('who reads a check-in (06 §12.1, §12.2; D56)', () => {
  let submitted: string;
  beforeAll(async () => {
    submitted = (await one<{ id: string }>(
      `SELECT r.id FROM record r JOIN cycle c ON c.id = r.cycle_id WHERE r.subject_person_id = ? AND c.period_key = '2026-12'`,
      engineer.personId,
    )).id;
  });

  it('gives the department head the content, HR admin metadata without the concern flag, a system admin a refusal and a peer nothing', async () => {
    expect((await readRecord(await context(head), submitted)).view).toBe('full');
    const hr = RecordView.parse(await readRecord(await context(hrAdmin), submitted));
    expect(hr.view).toBe('metadata');
    expect(Object.keys(hr)).not.toContain('current');
    expect(hr.concernFlag).toBeNull(); // content (06 §7.1): HR reads it only through a case (AZ-54)
    // The system admin role is a basis with technical metadata only, so the record's existence isn't secret (06 §5.4, AZ-38)
    await expect(readRecord(await context(systemAdmin), submitted)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(readRecord(await context(await person('SYN-T003')), submitted)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(readVersion(await context(hrAdmin), submitted, 1)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it("audits every read by the department head, and a participant's once a day (D71, AZ-102)", async () => {
    const views = async (who: RecordActor) =>
      (
        await one<{ n: number }>(
          "SELECT count(*) AS n FROM audit_event WHERE action = 'checkin.view' AND actor_person_ref = ? AND resource_ids_json = ?",
          who.personRef,
          JSON.stringify([submitted]),
        )
      ).n;
    const before = [await views(head), await views(engineer)];
    await readRecord(await context(head), submitted);
    await readRecord(await context(engineer), submitted);
    expect([await views(head), await views(engineer)]).toEqual([(before[0] ?? 0) + 1, before[1]]);
  });

  it("opens the seed's draft for its author alone (AZ-55 a)", async () => {
    const draft = await one<{ id: string; author: string; subject: string }>(
      `SELECT r.id, pa.employee_number AS author, ps.employee_number AS subject FROM record r
         JOIN person pa ON pa.id = r.author_person_id JOIN person ps ON ps.id = r.subject_person_id
        WHERE r.state = 'draft' AND pa.employee_number = 'SYN-T003'`,
    );
    const mine = full(await readRecord(await context(await person(draft.author)), draft.id));
    expect(mine.draft?.answers.map((a) => a.questionId)).toEqual(['conversation_date', 'pointers']);
    expect((await readRecord(await context(await person(draft.subject)), draft.id)).view).toBe('metadata');
    expect((await readRecord(await context(head), draft.id)).view).toBe('metadata');
    await expect(readRecord(await context(systemAdmin), draft.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(readRecord(await context(engineer), draft.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

/** A seed draft by its author's employee number (November, in grace). */
async function seedDraft(authorEmployeeNumber: string) {
  const row = await one<{ id: string; subject: string; assignment_id: string; record_on: string; version: number }>(
    `SELECT r.id, ps.employee_number AS subject, r.assignment_id, r.record_on, r.version FROM record r
       JOIN person pa ON pa.id = r.author_person_id JOIN person ps ON ps.id = r.subject_person_id
      WHERE r.state = 'draft' AND pa.employee_number = ?`,
    authorEmployeeNumber,
  );
  return { ...row, author: await person(authorEmployeeNumber), subjectActor: await person(row.subject) };
}

const bodyOn = (on: string, actionItems: DraftBody['actionItems'] = []): DraftBody => ({ recordOn: on, answers: answers(on), actionItems });

describe('submit (B-04)', () => {
  let d: Awaited<ReturnType<typeof seedDraft>>;
  beforeAll(async () => {
    d = await seedDraft('SYN-T003');
  });

  it('refuses a stale If-Match, naming the current version', async () => {
    await expect(submitRecord(await context(d.author), d.id, 7, bodyOn(d.record_on), key())).rejects.toMatchObject({
      code: 'CONFLICT_STALE',
      details: { version: d.version, state: 'draft' },
    });
  });

  it("holds the submission to the record's form and window", async () => {
    const onePointer = { ...bodyOn(d.record_on), answers: [answers(d.record_on)[0], { type: 'pointers', questionId: 'pointers', value: ['Only one.'] }] } as DraftBody;
    await expect(submitRecord(await context(d.author), d.id, d.version, onePointer, key())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: ['answers.1.value'] },
    });
    await expect(submitRecord(await context(d.author), d.id, d.version, bodyOn('2026-10-15'), key())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: ['recordOn'] },
    });
    const mismatch = { ...bodyOn(d.record_on), answers: answers('2026-11-20') };
    await expect(submitRecord(await context(d.author), d.id, d.version, mismatch, key())).rejects.toMatchObject({ details: { fields: ['answers.0.value'] } });
  });

  it('answers WINDOW_CLOSED once the grace period is over', async () => {
    const after = await context(d.author, '2026-12-06T00:00:00.000Z' as typeof NOW);
    await expect(submitRecord(after, d.id, d.version, bodyOn(d.record_on), key())).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it('lets only the author submit: the subject and a system admin are refused, a stranger finds nothing', async () => {
    await expect(submitRecord(await context(d.subjectActor), d.id, d.version, bodyOn(d.record_on), key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(submitRecord(await context(systemAdmin), d.id, d.version, bodyOn(d.record_on), key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(submitRecord(await context(engineer), d.id, d.version, bodyOn(d.record_on), key())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('answers a retry with the same Idempotency-Key with the record as it now stands, stale If-Match and all', async () => {
    const k = key();
    const first = await submitRecord(await context(d.author), d.id, d.version, bodyOn(d.record_on), k);
    const again = await submitRecord(await context(d.author), d.id, d.version, bodyOn(d.record_on), k);
    expect([first.replayed, again.replayed]).toEqual([false, true]);
    expect(again.value).toMatchObject({ state: 'submitted', currentSeq: 1, version: first.value.version });
    expect(await one('SELECT count(*) AS n FROM record_version WHERE record_id = ?', d.id)).toEqual({ n: 1 });
    await expect(submitRecord(await context(d.author), d.id, first.value.version, bodyOn(d.record_on), key())).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
      details: { guard: 'not_submittable' },
    });
  });
});

describe('discard (B-06)', () => {
  it('discards the draft and frees its assignment to start again; a retry is answered as done', async () => {
    const d = await seedDraft('SYN-T005');
    const k = key();
    expect(await discardDraft(await context(d.author), d.id, k)).toEqual({ replayed: false });
    expect(await one('SELECT state, assignment_id, draft_ct FROM record WHERE id = ?', d.id)).toEqual({ state: 'discarded', assignment_id: null, draft_ct: null });
    expect(await one('SELECT state, record_id FROM assignment WHERE id = ?', d.assignment_id)).toEqual({ state: 'pending', record_id: null });
    expect(await all('SELECT event FROM assignment_event WHERE assignment_id = ?', d.assignment_id)).toContainEqual({ event: 'discarded' });
    expect(await discardDraft(await context(d.author), d.id, k)).toEqual({ replayed: true });
    await expect(readRecord(await context(d.author), d.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const again = await startCheckin(await context(d.author), d.assignment_id, key());
    expect(again.value.id).not.toBe(d.id);
  });

  it("refuses another's draft: FORBIDDEN for its subject, NOT_FOUND for a stranger", async () => {
    const d = await seedDraft('SYN-T001');
    await expect(discardDraft(await context(d.subjectActor), d.id, key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(discardDraft(await context(engineer), d.id, key())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('carry-forward (T5; B-04 statements 6 to 8)', () => {
  /** A December check-in of Tech Manager A's, pending, whose subject has `n` or more open items from earlier ones. */
  async function pendingWithItems(n: number, not: string[] = []) {
    return one<{ id: string; subject_person_id: string }>(
      `SELECT a.id, a.subject_person_id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.period_key = '2026-12' AND a.state = 'pending' AND a.accountable_person_id = ?
          AND a.subject_person_id NOT IN (SELECT value FROM json_each(?))
          AND (SELECT count(*) FROM action_item i WHERE i.subject_person_id = a.subject_person_id AND i.state = 'open') >= ?
        ORDER BY a.id LIMIT 1`,
      manager.personId,
      JSON.stringify(not),
      n,
    );
  }
  const carriedAs = (id: string, state: 'open' | 'done' | 'dropped') => ({ id, text: 'As carried', owner: 'self' as const, state });
  let firstSubject = '';

  it('closes what is done, carries what is kept, and adds what is new', async () => {
    const a = await pendingWithItems(2);
    firstSubject = a.subject_person_id;
    const started = full((await startCheckin(await context(manager), a.id, key())).value);
    const carried = started.carriedActionItems;
    expect(carried.length).toBeGreaterThanOrEqual(2);
    expect(carried.every((i) => i.state === 'open' && i.text.length > 0 && i.originRecordId !== started.id)).toBe(true);
    const [done, kept] = carried as [ActionItem, ActionItem];
    const added = { text: 'Pair with a senior colleague on the data migration', owner: 'manager' as const, state: 'open' as const };
    const items = [carriedAs(done.id, 'done'), carriedAs(kept.id, 'open'), added];
    const view = full((await submitRecord(await context(manager), started.id, started.version, bodyOn('2026-12-02', items), key())).value);
    expect(await one('SELECT state, closed_in_record_id, carried_count FROM action_item WHERE id = ?', done.id)).toEqual({
      state: 'done',
      closed_in_record_id: started.id,
      carried_count: done.carriedCount,
    });
    expect(await one('SELECT state, carried_count FROM action_item WHERE id = ?', kept.id)).toEqual({ state: 'open', carried_count: kept.carriedCount + 1 });
    const listed = view.current?.actionItems ?? [];
    expect(listed.map((i) => i.id).slice(0, carried.length)).toEqual(carried.map((i) => i.id));
    expect(listed.at(-1)).toMatchObject({ text: added.text, owner: 'manager', state: 'open', originRecordId: started.id, carriedCount: 0 });
    expect(await one('SELECT action_items_open FROM record_version WHERE record_id = ?', started.id)).toEqual({ action_items_open: carried.length });
  });

  it('drops an item, and refuses an id it does not carry', async () => {
    const a = await pendingWithItems(1, [firstSubject]);
    const started = full((await startCheckin(await context(manager), a.id, key())).value);
    const [dropped] = started.carriedActionItems as [ActionItem];
    await expect(submitRecord(await context(manager), started.id, started.version, bodyOn('2026-12-02', [carriedAs(started.id, 'done')]), key())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: ['actionItems.0.id'] },
    });
    await submitRecord(await context(manager), started.id, started.version, bodyOn('2026-12-02', [carriedAs(dropped.id, 'dropped')]), key());
    expect(await one('SELECT state, closed_in_record_id FROM action_item WHERE id = ?', dropped.id)).toEqual({ state: 'dropped', closed_in_record_id: started.id });
  });
});

describe('acknowledge and amend (B-07, B-08; D87, D88)', () => {
  let r: { id: string; record_on: string; version: number };
  let subject: RecordActor;
  beforeAll(async () => {
    // A November check-in of Tech Manager A's, shared and still awaiting its acknowledgement, due 20 November.
    r = await one(
      `SELECT r.id, r.record_on, r.version FROM record r JOIN cycle c ON c.id = r.cycle_id
        WHERE c.period_key = '2026-11' AND r.author_person_id = ? AND r.state = 'submitted' AND r.ack_state = 'awaiting' AND r.ack_due_on < '2026-12-02'
        ORDER BY r.id LIMIT 1`,
      manager.personId,
    );
    const s = await one<{ employee_number: string }>('SELECT p.employee_number FROM record r JOIN person p ON p.id = r.subject_person_id WHERE r.id = ?', r.id);
    subject = await person(s.employee_number);
  });

  it('takes the acknowledgement from the subject alone', async () => {
    await expect(acknowledgeRecord(await context(manager), r.id, {}, key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(acknowledgeRecord(await context(await person('SYN-P001')), r.id, {}, key())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('records a late acknowledgement once per version', async () => {
    const out = full((await acknowledgeRecord(await context(subject), r.id, {}, key())).value);
    expect(out.ack.state).toBe('acknowledged');
    expect(out.ackNote).toBeNull();
    expect(await one('SELECT target_seq, late, comment_ct FROM acknowledgement WHERE target_id = ?', r.id)).toEqual({ target_seq: 1, late: 1, comment_ct: null });
    await expect(acknowledgeRecord(await context(subject), r.id, {}, key())).rejects.toMatchObject({ code: 'CONFLICT_STATE', details: { guard: 'not_acknowledgeable' } });
  });

  it('needs a reason it can use, and changes no action item', async () => {
    const amend = (x: Partial<AmendBody>) => ({ ...bodyOn(r.record_on), reasonCode: 'correction' as const, ...x });
    await expect(amendRecord(await context(manager), r.id, amend({ reasonCode: 'other' }), key())).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    await expect(amendRecord(await context(manager), r.id, amend({ reasonCode: 'returned' }), key())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: ['reasonCode'] },
    });
    const adding = amend({ actionItems: [{ text: 'A new action', owner: 'self', state: 'open' }] });
    await expect(amendRecord(await context(manager), r.id, adding, key())).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['actionItems.0'] } });
    await expect(amendRecord(await context(subject), r.id, amend({}), key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('amends: a new version with its reason, acknowledgement open again, and the employee told (NTF-05)', async () => {
    const before = RecordVersion.parse(await readVersion(await context(manager), r.id, 1));
    const body = { ...bodyOn(r.record_on), answers: answers(r.record_on, 'Two deliverables slipped; we agreed a recovery plan.'), reasonCode: 'added_detail' as const };
    const view = full((await amendRecord(await context(manager), r.id, body, key())).value);
    expect(view).toMatchObject({ currentSeq: 2, concernFlag: true, ack: { state: 'awaiting', dueOn: '2026-12-09', acknowledgedAt: null } });
    expect(view.versions.map((v) => [v.seq, v.amendReasonCode])).toEqual([
      [1, null],
      [2, 'added_detail'],
    ]);
    expect(view.current?.actionItems.map((i) => i.id)).toEqual(before.actionItems.map((i) => i.id));
    const note = await one<{ template_key: string }>('SELECT template_key FROM notification WHERE natural_key = ?', `shared:${r.id}:2:${subject.personId}`);
    expect(note.template_key).toBe('NTF-05');
    expect(RecordVersion.parse(await readVersion(await context(manager), r.id, 1))).toEqual(before); // BR-32
  });

  it('takes the subject’s acknowledgement of the new version, on time', async () => {
    const out = full((await acknowledgeRecord(await context(subject), r.id, { note: 'Agreed.' }, key())).value);
    expect([out.ack.state, out.ackNote]).toEqual(['acknowledged', 'Agreed.']);
    expect(await all('SELECT target_seq, late FROM acknowledgement WHERE target_id = ? ORDER BY target_seq', r.id)).toEqual([
      { target_seq: 1, late: 1 },
      { target_seq: 2, late: 0 },
    ]);
  });
});

describe("acknowledgement due days from the programme (D25, CFG-102)", () => {
  it("takes the cycle's ack_due_days setting over the definition's 7", async () => {
    const programme = await one<{ id: string }>(`SELECT id FROM programme WHERE key = 'tech-growth-checkins'`);
    await env.DB.prepare(
      `INSERT INTO programme_setting (programme_id, key, seq, value_json, reason_code, set_by_person_id, created_at)
       VALUES (?, 'ack_due_days', 1, '10', 'programme_owner_change', ?, '2026-11-15T04:30:00.000Z')`,
    )
      .bind(programme.id, head.personId)
      .run();
    const a = await one<{ id: string }>(
      `SELECT a.id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.period_key = '2026-12' AND a.state = 'pending' AND a.accountable_person_id = ? ORDER BY a.id LIMIT 1`,
      manager.personId,
    );
    const started = full((await startCheckin(await context(manager), a.id, key())).value);
    const view = full((await submitRecord(await context(manager), started.id, started.version, bodyOn('2026-12-02'), key())).value);
    expect(view.ack.dueOn).toBe('2026-12-12');
  });
});

describe('own action items (API-010)', () => {
  // Not one of Tech Manager A's reports, whose items the tests above close.
  async function openItem(owner: 'self' | 'manager') {
    const row = await one<{ id: string; subject: string; version: number }>(
      `SELECT i.id, p.employee_number AS subject, i.version FROM action_item i JOIN person p ON p.id = i.subject_person_id
        WHERE i.state = 'open' AND i.owner = ? AND p.employee_number = 'SYN-T201'`,
      owner,
    );
    return { ...row, subjectActor: await person(row.subject) };
  }
  it('lets the subject mark their own item done, once', async () => {
    const item = await openItem('self');
    const k = key();
    const out = await markItemDone(await context(item.subjectActor), item.id, k);
    expect(ActionItem.parse(out.value)).toMatchObject({ id: item.id, state: 'done', owner: 'self' });
    expect(await one('SELECT state, version FROM action_item WHERE id = ?', item.id)).toEqual({ state: 'done', version: item.version + 1 });
    const audit = await one<{ action: string; resource_type: string; dedupe_key: string }>(
      'SELECT action, resource_type, dedupe_key FROM audit_event WHERE resource_ids_json = ?',
      JSON.stringify([item.id]),
    );
    expect(audit).toEqual({ action: 'action_item.status', resource_type: 'action_item', dedupe_key: `idem:${item.subjectActor.personRef}:${k}` });
    expect((await markItemDone(await context(item.subjectActor), item.id, k)).replayed).toBe(true);
    await expect(markItemDone(await context(item.subjectActor), item.id, key())).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it("refuses the manager's items to the subject, and anyone else's items to everyone", async () => {
    const item = await openItem('manager');
    await expect(markItemDone(await context(item.subjectActor), item.id, key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(markItemDone(await context(engineer), item.id, key())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('a delegate (AZ-63 to AZ-69; B-03, B-08)', () => {
  let delegate: RecordActor; // Tech Manager B
  /** Tech Manager A's next pending December check-in, delegated by `from` to Tech Manager B. */
  async function delegated(from: RecordActor) {
    const a = await one<{ id: string; subject_person_id: string }>(
      `SELECT a.id, a.subject_person_id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.period_key = '2026-12' AND a.state = 'pending' AND a.accountable_person_id = ? ORDER BY a.id LIMIT 1`,
      manager.personId,
    );
    const grant = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO delegation (id, subject_person_id, delegator_person_id, delegate_person_id, created_by_role, valid_from, valid_to, covers_from, state, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, 'manager', '2026-12-01', '2026-12-31', '2026-04-01', 'active', ?, ?, 1)`,
    )
      .bind(grant, a.subject_person_id, from.personId, delegate.personId, NOW, NOW)
      .run();
    return { assignmentId: a.id, grant };
  }
  beforeAll(async () => {
    delegate = await person('SYN-T003');
  });

  it('starts and submits for the manager, who is named on the record, the version and the audit; the manager amends', async () => {
    const { assignmentId, grant } = await delegated(manager);
    const started = full((await startCheckin(await context(delegate), assignmentId, key())).value);
    expect([started.author.id, started.onBehalfOf?.id]).toEqual([delegate.personId, manager.personId]);
    const view = full((await submitRecord(await context(delegate), started.id, started.version, bodyOn('2026-12-02'), key())).value);
    expect(view.versions[0]?.onBehalfOf?.id).toBe(manager.personId);
    expect(await one('SELECT on_behalf_of_ref, basis, grant_id FROM audit_event WHERE action = ? AND resource_ids_json = ?', 'checkin.submit', JSON.stringify([started.id]))).toEqual({
      on_behalf_of_ref: manager.personRef,
      basis: 'delegate',
      grant_id: grant,
    });
    const amended = full((await amendRecord(await context(manager), started.id, { ...bodyOn('2026-12-02'), reasonCode: 'correction' }, key())).value);
    expect(amended.currentSeq).toBe(2);
  });

  it("refuses a start to someone else's delegate", async () => {
    const { assignmentId } = await delegated(head);
    await expect(startCheckin(await context(delegate), assignmentId, key())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

