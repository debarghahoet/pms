// One-on-ones on a database as production starts (migrations only): the whole flow between a manager and a report, a
// series carrying its open items on, and what a stranger, a skip-level head and an administrator may and may not see.
// Every person is synthetic, named by role.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsMeeting, WsMeetingActions, WsMeetingItem, WsMeetingList, WsMeetingNoteSaved, WsMeetingOutcome, WsMeetingSummary } from '@pms/contracts/api';
import { addPerson, call, createTestOrg, NOW, rows, type TestOrg, type TestPerson, TODAY } from '../core/testkit.ts';
import { meetingsEndpoints } from './endpoints.ts';

let org: TestOrg;
let exited: TestPerson;

const go = <T>(id: string, who: TestPerson, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  org.ctx(who).then((ctx) => call<T>(meetingsEndpoints, id, ctx, input));

const schedule = (who: TestPerson, other: TestPerson, extra: Record<string, unknown> = {}) =>
  go<WsMeetingSummary>('API-242', who, { body: { participantId: other.id, scheduledOn: TODAY, ...extra } });
const detail = (id: string, who: TestPerson) => go<WsMeeting>('API-243', who, { params: { id } });
const addItem = (id: string, who: TestPerson, body: Record<string, unknown>) => go<WsMeetingItem>('API-247', who, { params: { id }, body });
const note = (id: string, who: TestPerson, visibility: 'shared' | 'private', body: string) =>
  go<WsMeetingNoteSaved>('API-251', who, { params: { id }, body: { visibility, body } });

beforeAll(async () => {
  org = await createTestOrg();
  exited = await addPerson('Former Member A', { status: 'exited' });
});

describe('an empty workspace', () => {
  it('lists nothing, with figures of zero, for anyone', async () => {
    const list = await go<WsMeetingList>('API-240', org.managerA);
    expect(list).toEqual({
      items: [],
      hasMore: false,
      figures: { next: null, upcoming: 0, openActionItems: 0, overdueActionItems: 0, completedLast30: 0, completedPrevious30: 0 },
    });
    expect((await go<WsMeetingActions>('API-241', org.reportA1)).items).toEqual([]);
    expect((await go<WsMeetingList>('API-240', org.reportA1, { query: { view: 'past' } })).items).toEqual([]);
  });
});

describe('scheduling', () => {
  it('schedules a meeting with an active person, and only that', async () => {
    const made = await schedule(org.managerA, org.reportA1, { startTime: '15:30' });
    expect(made).toMatchObject({ state: 'scheduled', cadence: 'none', scheduledOn: TODAY, startTime: '15:30', access: 'participant', open: { talkingPoints: 0, actionItems: 0 } });
    expect(made.organizer.displayName).toBe('Manager A');
    expect(made.participant.displayName).toBe('Report A1');
    expect(await rows('SELECT series_id FROM ws_meeting WHERE id = ?1', made.id)).toEqual([{ series_id: null }]);

    await expect(schedule(org.managerA, org.managerA)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); // not with oneself
    await expect(schedule(org.managerA, exited)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); // someone who has left
    await expect(schedule(org.managerA, org.reportA1, { scheduledOn: '2026-12-08' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); // yesterday
    await expect(schedule(org.managerA, org.reportA1, { startTime: '29:00' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); // not a time
  });

  it('is open to any two people, not only a manager and a report', async () => {
    const peers = await schedule(org.reportA1, org.reportA2);
    expect(peers.organizer.displayName).toBe('Report A1');
  });
});

describe('the main flow between a manager and a report', () => {
  let meeting: WsMeetingSummary;
  let carriedPoint: WsMeetingItem;
  let openAction: WsMeetingItem;

  it('builds an agenda, action items and notes that both can read, and private notes only their author', async () => {
    meeting = await schedule(org.managerA, org.reportA1, { cadence: 'weekly', startTime: '10:00' });
    const id = meeting.id;
    expect(await rows('SELECT series_id FROM ws_meeting WHERE id = ?1', id)).toEqual([{ series_id: expect.any(String) }]);

    const first = await addItem(id, org.managerA, { kind: 'talking_point', text: 'Plan for the quarter' });
    const second = await addItem(id, org.reportA1, { kind: 'talking_point', text: 'Growth conversation' });
    const third = await addItem(id, org.reportA1, { kind: 'talking_point', text: 'Open question about the rota' });
    expect([first.ordinal, second.ordinal, third.ordinal]).toEqual([0, 1, 2]);
    expect(second.authorId).toBe(org.reportA1.id);

    // either person reorders and ticks off
    const order = await go<{ itemIds: string[] }>('API-250', org.reportA1, { params: { id }, body: { itemIds: [third.id, first.id, second.id] } });
    expect(order.itemIds).toEqual([third.id, first.id, second.id]);
    await go('API-248', org.managerA, { params: { id, itemId: first.id }, body: { done: true } });
    carriedPoint = third;

    // an action item for the report, due soon, and one for the manager
    openAction = await addItem(id, org.managerA, { kind: 'action_item', text: 'Share the growth framework', ownerId: org.reportA1.id, dueOn: '2026-12-11' });
    expect(openAction.ownerId).toBe(org.reportA1.id);
    const done = await addItem(id, org.reportA1, { kind: 'action_item', text: 'Book the review room' });
    expect(done.ownerId).toBe(org.reportA1.id); // the person adding it, unless another is named
    await go('API-248', org.reportA1, { params: { id, itemId: done.id }, body: { done: true } });

    // notes: each person's shared note is both people's to read; each private note is its author's alone
    await note(id, org.managerA, 'shared', 'Agreed to look at scope next week.');
    await note(id, org.reportA1, 'shared', 'Thanks for the clear steer.');
    await note(id, org.managerA, 'private', 'Manager A private: watch workload.');
    await note(id, org.reportA1, 'private', 'Report A1 private: thinking about a move.');

    const asManager = await detail(id, org.managerA);
    expect(asManager.meeting.open).toEqual({ talkingPoints: 2, actionItems: 1 });
    expect(asManager.content?.agenda.map((item) => item.text)).toEqual(['Open question about the rota', 'Plan for the quarter', 'Growth conversation']);
    expect(asManager.content?.agenda.map((item) => item.done)).toEqual([false, true, false]);
    expect(asManager.content?.actions.map((item) => item.text)).toEqual(['Share the growth framework', 'Book the review room']);
    const managerNotes = asManager.content?.notes ?? [];
    expect(managerNotes.map((n) => [n.visibility, n.authorId === org.managerA.id ? 'me' : 'them'])).toEqual([
      ['private', 'me'],
      ['shared', 'me'],
      ['shared', 'them'],
    ]);
    expect(managerNotes.map((n) => n.body).join('|')).not.toContain('Report A1 private');

    const asReport = await detail(id, org.reportA1);
    const reportNotes = asReport.content?.notes ?? [];
    expect(reportNotes.filter((n) => n.visibility === 'private').map((n) => n.body)).toEqual(['Report A1 private: thinking about a move.']);
    expect(reportNotes.map((n) => n.body).join('|')).not.toContain('Manager A private');
    expect(reportNotes.filter((n) => n.visibility === 'shared')).toHaveLength(2);

    // a note replaces the author's last of its kind, and an empty one removes it
    const edited = await note(id, org.managerA, 'shared', 'Agreed to look at scope in the new year.');
    expect(edited.note?.body).toContain('new year');
    expect((await detail(id, org.managerA)).content?.notes.filter((n) => n.visibility === 'shared')).toHaveLength(2);
    expect(await note(id, org.managerA, 'shared', '   ')).toEqual({ note: null });
    expect((await detail(id, org.managerA)).content?.notes.filter((n) => n.visibility === 'shared')).toHaveLength(1);
    await note(id, org.managerA, 'shared', 'Agreed to look at scope in the new year.');
  });

  it('seals every text it stores', async () => {
    const stored = await rows<{ text_ct: string }>('SELECT text_ct FROM ws_meeting_item WHERE meeting_id = ?1', meeting.id);
    const notes = await rows<{ body_ct: string }>('SELECT body_ct FROM ws_meeting_note WHERE meeting_id = ?1', meeting.id);
    expect(stored.length).toBeGreaterThan(0);
    for (const { text_ct } of stored) {
      expect(text_ct).toMatch(/^v1\./);
      expect(text_ct).not.toContain('growth');
    }
    for (const { body_ct } of notes) {
      expect(body_ct).toMatch(/^v1\./);
      expect(body_ct).not.toContain('private');
    }
  });

  it('lets only the author reword or remove an item, and either person tick it off', async () => {
    const id = meeting.id;
    await expect(go('API-248', org.reportA1, { params: { id, itemId: openAction.id }, body: { text: 'Reworded by the other person' } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-249', org.reportA1, { params: { id, itemId: openAction.id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const reworded = await go<WsMeetingItem>('API-248', org.managerA, { params: { id, itemId: openAction.id }, body: { text: 'Share the growth framework early', dueOn: '2026-12-12' } });
    expect(reworded).toMatchObject({ text: 'Share the growth framework early', dueOn: '2026-12-12' });
    // an owner has to be one of the two people, and only an action item has one
    await expect(go('API-248', org.managerA, { params: { id, itemId: openAction.id }, body: { ownerId: org.reportA2.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(go('API-248', org.managerA, { params: { id, itemId: carriedPoint.id }, body: { dueOn: '2026-12-12' } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    // an item of another meeting is not found by this one's path
    const other = await schedule(org.managerA, org.reportA2);
    await expect(go('API-248', org.managerA, { params: { id: other.id, itemId: openAction.id }, body: { done: true } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // a talking point may be removed by its author; the order must name every one
    const extra = await addItem(id, org.reportA1, { kind: 'talking_point', text: 'A point to remove' });
    await expect(go('API-250', org.managerA, { params: { id }, body: { itemIds: [carriedPoint.id] } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await go('API-249', org.reportA1, { params: { id, itemId: extra.id } })).toEqual({ id: extra.id });
    expect(await rows('SELECT id FROM ws_meeting_item WHERE id = ?1', extra.id)).toEqual([]);
  });

  it('completes the meeting, makes the next one in the series and carries the open items to it', async () => {
    const ctx = await org.ctx(org.managerA);
    const out = await call<WsMeetingOutcome>(meetingsEndpoints, 'API-246', ctx, { params: { id: meeting.id }, body: {} });
    expect(ctx.budget.usage().q).toBeLessThanOrEqual(12); // sealing the copies does not spend a query each
    expect(out).toMatchObject({ changed: 1, next: { scheduledOn: '2026-12-16', state: 'scheduled' }, carried: { talkingPoints: 2, actionItems: 1 } });
    const nextId = out.next?.id ?? '';

    const done = await detail(meeting.id, org.reportA1);
    expect(done.meeting).toMatchObject({ state: 'completed', open: { talkingPoints: 0, actionItems: 0 } }); // moved on, so none is open here
    expect(done.content?.next?.id).toBe(nextId);
    expect(done.content?.agenda.filter((item) => item.carriedForward).map((item) => item.text)).toEqual(['Open question about the rota', 'Growth conversation']);

    const next = await detail(nextId, org.reportA1);
    expect(next.meeting).toMatchObject({ state: 'scheduled', scheduledOn: '2026-12-16', startTime: '10:00', cadence: 'weekly', open: { talkingPoints: 2, actionItems: 1 } });
    expect(next.content?.previous?.id).toBe(meeting.id);
    expect(next.content?.agenda.map((item) => [item.text, item.carriedOver])).toEqual([
      ['Open question about the rota', true],
      ['Growth conversation', true],
    ]);
    expect(next.content?.agenda[0]?.authorId).toBe(org.reportA1.id); // the copy keeps its author
    expect(next.content?.actions.map((item) => [item.text, item.ownerId, item.dueOn, item.done])).toEqual([['Share the growth framework early', org.reportA1.id, '2026-12-12', false]]);
    expect(next.content?.notes).toEqual([]); // notes do not carry over

    // the action item shows once across meetings: its copy, not the original
    const mine = await go<WsMeetingActions>('API-241', org.reportA1);
    expect(mine.items.map((row) => [row.item.text, row.meeting.id])).toEqual([['Share the growth framework early', nextId]]);
    const all = await go<WsMeetingActions>('API-241', org.reportA1, { query: { state: 'all' } });
    expect(all.items.map((row) => row.item.text).sort()).toEqual(['Book the review room', 'Share the growth framework early']);
    expect((await go<WsMeetingActions>('API-241', org.managerA, { query: { owner: 'them' } })).items).toHaveLength(1);
    expect((await go<WsMeetingActions>('API-241', org.managerA, { query: { owner: 'me' } })).items).toEqual([]);

    // what a completed meeting no longer accepts
    await expect(go('API-246', org.managerA, { params: { id: meeting.id }, body: {} })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(addItem(meeting.id, org.managerA, { kind: 'talking_point', text: 'Too late' })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    expect((await addItem(meeting.id, org.managerA, { kind: 'action_item', text: 'Follow-up written afterwards' })).kind).toBe('action_item');

    // the lists: past holds the completed one, upcoming the next, and the figures say so
    const upcoming = await go<WsMeetingList>('API-240', org.reportA1);
    expect(upcoming.items.map((m) => m.id)).toContain(nextId);
    expect(upcoming.items.find((m) => m.id === nextId)?.open).toEqual({ talkingPoints: 2, actionItems: 1 });
    expect(upcoming.figures).toMatchObject({ upcoming: 3, openActionItems: 1, overdueActionItems: 0, completedLast30: 1, completedPrevious30: 0 });
    const past = await go<WsMeetingList>('API-240', org.reportA1, { query: { view: 'past' } });
    expect(past.items.map((m) => m.id)).toEqual([meeting.id]);
  });
});

describe('a series cancelled or moved', () => {
  it('skips one meeting and keeps the series, or ends it', async () => {
    const first = await schedule(org.managerA, org.reportA2, { cadence: 'fortnightly' });
    await addItem(first.id, org.reportA2, { kind: 'talking_point', text: 'Carry this on' });
    const skipped = await go<WsMeetingOutcome>('API-245', org.managerA, { params: { id: first.id }, body: { scope: 'this' } });
    expect(skipped).toMatchObject({ changed: 1, next: { scheduledOn: '2026-12-23' }, carried: { talkingPoints: 1, actionItems: 0 } });
    expect((await detail(first.id, org.managerA)).meeting.state).toBe('cancelled');
    const nextId = skipped.next?.id ?? '';
    expect((await detail(nextId, org.managerA)).content?.agenda.map((item) => item.text)).toEqual(['Carry this on']);

    const ended = await go<WsMeetingOutcome>('API-245', org.reportA2, { params: { id: nextId }, body: { scope: 'following' } });
    expect(ended).toMatchObject({ changed: 1, next: null });
    expect((await detail(nextId, org.managerA)).meeting.state).toBe('cancelled');
    expect(await rows(`SELECT id FROM ws_meeting WHERE series_id = (SELECT series_id FROM ws_meeting WHERE id = ?1) AND state = 'scheduled'`, first.id)).toEqual([]);
    await expect(go('API-245', org.managerA, { params: { id: nextId }, body: {} })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('moves one meeting and keeps the rhythm, or moves the whole series', async () => {
    const first = await schedule(org.reportA2, org.managerA, { cadence: 'weekly', scheduledOn: '2026-12-14' });
    const alone = await go<WsMeetingOutcome>('API-244', org.managerA, { params: { id: first.id }, body: { scheduledOn: '2026-12-15', startTime: '09:00', scope: 'this' } });
    expect(alone).toMatchObject({ changed: 1, next: { scheduledOn: '2026-12-21' } }); // the rhythm stays: a week after the original date
    expect((await detail(first.id, org.managerA)).meeting).toMatchObject({ scheduledOn: '2026-12-15', startTime: '09:00' });

    const whole = await go<WsMeetingOutcome>('API-244', org.reportA2, { params: { id: first.id }, body: { scheduledOn: '2026-12-17', startTime: null, scope: 'following' } });
    expect(whole.changed).toBe(2); // this one and the one waiting, both two days later
    expect((await detail(alone.next?.id ?? '', org.managerA)).meeting.scheduledOn).toBe('2026-12-23');
    // completing the moved one finds the next already waiting: no second is made
    const completed = await go<WsMeetingOutcome>('API-246', org.managerA, { params: { id: first.id }, body: {} });
    expect(completed.next?.id).toBe(alone.next?.id);
    expect(await rows(`SELECT id FROM ws_meeting WHERE series_id = (SELECT series_id FROM ws_meeting WHERE id = ?1)`, first.id)).toHaveLength(2);
    await expect(go('API-244', org.managerA, { params: { id: first.id }, body: { scheduledOn: '2026-12-18', startTime: null } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(go('API-244', org.managerA, { params: { id: alone.next?.id ?? '' }, body: { scheduledOn: '2026-12-01', startTime: null } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('who may know of a meeting', () => {
  let meeting: WsMeetingSummary;
  let item: WsMeetingItem;
  const strangers = (): [string, TestPerson][] => [
    ['Report B1', org.reportB1],
    ['Manager B', org.managerB],
    ['Department Head A', org.head], // above both of them, and still no basis
    ['Report A2', org.reportA2],
  ];

  beforeAll(async () => {
    meeting = await schedule(org.managerA, org.reportA1, { cadence: 'monthly' });
    item = await addItem(meeting.id, org.reportA1, { kind: 'talking_point', text: 'Something personal' });
    await note(meeting.id, org.reportA1, 'private', 'Report A1 private: a private worry.');
    await note(meeting.id, org.managerA, 'shared', 'A shared note.');
  });

  it('is not found, by anything, for a stranger', async () => {
    for (const [label, who] of strangers()) {
      const id = meeting.id;
      const input = { params: { id } };
      await expect(go('API-243', who, input), `${label} reads`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(addItem(id, who, { kind: 'talking_point', text: 'Intruding' }), `${label} adds`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-248', who, { params: { id, itemId: item.id }, body: { done: true } }), `${label} ticks`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-249', who, { params: { id, itemId: item.id } }), `${label} removes`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-250', who, { params: { id }, body: { itemIds: [item.id] } }), `${label} reorders`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(note(id, who, 'private', 'Writing in someone else’s meeting'), `${label} writes a note`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-244', who, { params: { id }, body: { scheduledOn: '2026-12-20', startTime: null } }), `${label} moves`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-245', who, { params: { id }, body: {} }), `${label} cancels`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(go('API-246', who, { params: { id }, body: {} }), `${label} completes`).rejects.toMatchObject({ code: 'NOT_FOUND' });
      // and the lists never name it
      const list = await go<WsMeetingList>('API-240', who);
      expect(list.items.map((m) => m.id), `${label} lists`).not.toContain(id);
      expect((await go<WsMeetingActions>('API-241', who, { query: { state: 'all', owner: 'all' } })).items.map((row) => row.meeting.id), `${label} lists actions`).not.toContain(id);
      await expect(go('API-240', who, { query: { scope: 'everyone' } }), `${label} asks for everyone`).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    // an id that names nothing answers as a stranger's does
    await expect(go('API-243', org.managerA, { params: { id: '00000000-0000-4000-8000-000000000001' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('shows an administrator that it exists, between whom and when, and nothing in it', async () => {
    const seen = await detail(meeting.id, org.admin);
    expect(seen.content).toBeNull();
    expect(seen.meeting).toMatchObject({ id: meeting.id, access: 'admin', open: null, scheduledOn: TODAY, state: 'scheduled' });
    expect([seen.meeting.organizer.displayName, seen.meeting.participant.displayName]).toEqual(['Manager A', 'Report A1']);
    expect(JSON.stringify(seen)).not.toMatch(/personal|worry|shared note/);

    const everyone = await go<WsMeetingList>('API-240', org.admin, { query: { scope: 'everyone' } });
    const row = everyone.items.find((m) => m.id === meeting.id);
    expect(row).toMatchObject({ access: 'admin', open: null });
    expect(JSON.stringify(everyone)).not.toMatch(/personal|worry/);
    // the administrator's own list and action items are their own, as anyone's
    expect((await go<WsMeetingList>('API-240', org.admin)).items).toEqual([]);
    expect((await go<WsMeetingActions>('API-241', org.admin, { query: { state: 'all', owner: 'all' } })).items).toEqual([]);

    const id = meeting.id;
    await expect(addItem(id, org.admin, { kind: 'talking_point', text: 'Admin writing' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(note(id, org.admin, 'shared', 'Admin note')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-245', org.admin, { params: { id }, body: {} })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-246', org.admin, { params: { id }, body: {} })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('never gives a private note to anyone but its author, not even while an administrator views as them', async () => {
    const asAuthor = await detail(meeting.id, org.reportA1);
    expect(asAuthor.content?.notes.map((n) => n.body)).toContain('Report A1 private: a private worry.');

    const viewing = { ...(await org.ctx(org.reportA1)), viewAs: { adminPersonId: org.admin.id, adminPersonRef: 'ref-admin', adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } };
    const seen = await call<WsMeeting>(meetingsEndpoints, 'API-243', viewing, { params: { id: meeting.id } });
    expect(seen.content?.notes.map((n) => n.body)).toEqual(['A shared note.']);
    expect(JSON.stringify(seen)).not.toContain('private worry');
    // the other person never sees it either
    expect(JSON.stringify(await detail(meeting.id, org.managerA))).not.toContain('private worry');
  });

  it('keeps a person from writing a note that is another person’s', async () => {
    // a person writes only their own note: saving never touches the other person's, of either visibility
    await note(meeting.id, org.managerA, 'private', 'Manager A private: separate from the report’s.');
    const mine = await rows<{ author_person_id: string }>(`SELECT author_person_id FROM ws_meeting_note WHERE meeting_id = ?1 AND visibility = 'private' ORDER BY author_person_id`, meeting.id);
    expect(mine.map((r) => r.author_person_id).sort()).toEqual([org.managerA.id, org.reportA1.id].sort());
    expect((await detail(meeting.id, org.reportA1)).content?.notes.filter((n) => n.visibility === 'private').map((n) => n.body)).toEqual(['Report A1 private: a private worry.']);
  });

  it('refuses a body that names more than the contract allows', async () => {
    await expect(addItem(meeting.id, org.managerA, { kind: 'talking_point', text: 'x'.repeat(501) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(addItem(meeting.id, org.managerA, { kind: 'talking_point', text: 'Point', ownerId: org.managerA.id })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(addItem(meeting.id, org.managerA, { kind: 'action_item', text: 'Action', ownerId: org.reportA2.id })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(note(meeting.id, org.managerA, 'shared', 'y'.repeat(4001))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('holds at most 50 talking points', async () => {
    const full = await schedule(org.managerB, org.reportB1);
    for (let i = 0; i < 50; i += 1) await addItem(full.id, org.managerB, { kind: 'talking_point', text: `Point ${i}` });
    await expect(addItem(full.id, org.managerB, { kind: 'talking_point', text: 'One too many' })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    expect((await addItem(full.id, org.managerB, { kind: 'action_item', text: 'Actions have their own room' })).kind).toBe('action_item');
  });
});

// An independent review's findings: each case failed before its fix.
describe('a series: "this and following" means this one and the ones after it', () => {
  it('cancels and moves only the meetings from this one on, and never carries items back to an earlier one', async () => {
    // moving the first alone makes the second now, so the series holds two scheduled meetings: 15 and 21 December
    const first = await schedule(org.head, org.managerB, { cadence: 'weekly', scheduledOn: '2026-12-14' });
    const moved = await go<WsMeetingOutcome>('API-244', org.head, { params: { id: first.id }, body: { scheduledOn: '2026-12-15', startTime: null, scope: 'this' } });
    const secondId = moved.next?.id ?? '';
    expect(moved.next?.scheduledOn).toBe('2026-12-21');

    // moving the second and the rest leaves the first where it is
    const shifted = await go<WsMeetingOutcome>('API-244', org.managerB, { params: { id: secondId }, body: { scheduledOn: '2026-12-23', startTime: null, scope: 'following' } });
    expect(shifted.changed).toBe(1);
    expect((await detail(first.id, org.head)).meeting.scheduledOn).toBe('2026-12-15');

    // completing the second carries its open items forward, not back to the first
    await addItem(secondId, org.head, { kind: 'talking_point', text: 'Forward only' });
    const completed = await go<WsMeetingOutcome>('API-246', org.head, { params: { id: secondId }, body: {} });
    expect(completed.next?.id).not.toBe(first.id);
    expect(completed.next?.scheduledOn).toBe('2026-12-30');
    expect((await detail(first.id, org.head)).content?.agenda).toEqual([]);

    // ending the series from the third leaves the first, which comes before it, scheduled
    const ended = await go<WsMeetingOutcome>('API-245', org.head, { params: { id: completed.next?.id ?? '' }, body: { scope: 'following' } });
    expect(ended.changed).toBe(1);
    expect((await detail(first.id, org.head)).meeting.state).toBe('scheduled');
  });
});

describe('items that moved on, and items of a cancelled meeting', () => {
  let first: WsMeetingSummary;
  let original: WsMeetingItem;
  let nextId: string;

  beforeAll(async () => {
    first = await schedule(org.head, org.reportB1, { cadence: 'weekly' });
    original = await addItem(first.id, org.head, { kind: 'action_item', text: 'Draft the hiring plan' });
    const out = await go<WsMeetingOutcome>('API-246', org.head, { params: { id: first.id }, body: {} });
    nextId = out.next?.id ?? '';
  });

  it('refuses a change to an item that has moved to the next meeting: its copy there is the one that counts', async () => {
    await expect(go('API-248', org.head, { params: { id: first.id, itemId: original.id }, body: { done: true } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(go('API-248', org.reportB1, { params: { id: first.id, itemId: original.id }, body: { ownerId: org.reportB1.id } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('removes a carried item for good: it does not come back, open, from the meeting it was carried from', async () => {
    const copy = (await detail(nextId, org.head)).content?.actions[0];
    expect(copy?.carriedOver).toBe(true);
    await go('API-249', org.head, { params: { id: nextId, itemId: copy?.id ?? '' } });
    const mine = await go<WsMeetingActions>('API-241', org.head, { query: { state: 'all' } });
    expect(mine.items.map((row) => row.item.text)).not.toContain('Draft the hiring plan');
    expect((await detail(first.id, org.head)).meeting.open).toEqual({ talkingPoints: 0, actionItems: 0 });
    expect((await go<WsMeetingList>('API-240', org.head)).figures.openActionItems).toBe(0);
  });

  it('lets an open action item of a cancelled meeting be ticked off or removed, so it never stays open for good', async () => {
    const once = await schedule(org.head, org.reportB1);
    const item = await addItem(once.id, org.reportB1, { kind: 'action_item', text: 'Send the notes', dueOn: '2026-12-10' });
    const other = await addItem(once.id, org.reportB1, { kind: 'action_item', text: 'Book a room' });
    await go('API-245', org.head, { params: { id: once.id }, body: {} });
    expect((await go<WsMeetingItem>('API-248', org.reportB1, { params: { id: once.id, itemId: item.id }, body: { done: true } })).done).toBe(true);
    expect(await go('API-249', org.reportB1, { params: { id: once.id, itemId: other.id } })).toEqual({ id: other.id });
    // still nothing new on a cancelled meeting, and talking points stay closed
    await expect(addItem(once.id, org.reportB1, { kind: 'action_item', text: 'Too late' })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });
});

describe('the item limit holds when items are carried', () => {
  it('carries only what fits in the next meeting, and leaves the rest open where it was', async () => {
    const first = await schedule(org.head, org.reportA2, { cadence: 'weekly', scheduledOn: '2026-12-14' });
    const moved = await go<WsMeetingOutcome>('API-244', org.head, { params: { id: first.id }, body: { scheduledOn: '2026-12-15', startTime: null, scope: 'this' } });
    const secondId = moved.next?.id ?? '';
    for (let i = 0; i < 50; i += 1) await addItem(secondId, org.head, { kind: 'talking_point', text: `Point ${i}` });
    const left = await addItem(first.id, org.reportA2, { kind: 'talking_point', text: 'No room for this one' });

    const skipped = await go<WsMeetingOutcome>('API-245', org.head, { params: { id: first.id }, body: { scope: 'this' } });
    expect(skipped).toMatchObject({ next: { id: secondId }, carried: { talkingPoints: 0, actionItems: 0 } });
    expect((await detail(secondId, org.head)).content?.agenda).toHaveLength(50);
    const stays = (await detail(first.id, org.head)).content?.agenda.find((item) => item.id === left.id);
    expect(stays).toMatchObject({ done: false, carriedForward: false });
  });
});

describe('an administrator who is not in a meeting changes nothing in it', () => {
  it('is refused every write, not only the ones that make or end things', async () => {
    const meeting = await schedule(org.managerA, org.reportA2);
    const item = await addItem(meeting.id, org.reportA2, { kind: 'talking_point', text: 'Between us' });
    const id = meeting.id;
    await expect(go('API-244', org.admin, { params: { id }, body: { scheduledOn: '2026-12-20', startTime: null } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-248', org.admin, { params: { id, itemId: item.id }, body: { done: true } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-249', org.admin, { params: { id, itemId: item.id } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(go('API-250', org.admin, { params: { id }, body: { itemIds: [item.id] } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('a meeting whose day has gone by and was never marked held', () => {
  it('is Past, never Upcoming, never the next one and never counted as upcoming', async () => {
    const missed = await schedule(org.managerB, org.reportB1);
    const before = (await go<WsMeetingList>('API-240', org.reportB1)).figures.upcoming;
    await rows("UPDATE ws_meeting SET scheduled_on = '2026-12-02' WHERE id = ?1", missed.id);
    const upcoming = await go<WsMeetingList>('API-240', org.reportB1);
    expect(upcoming.items.map((m) => m.id)).not.toContain(missed.id);
    expect(upcoming.figures.next?.id).not.toBe(missed.id);
    expect(upcoming.figures.upcoming).toBe(before - 1);
    const past = await go<WsMeetingList>('API-240', org.reportB1, { query: { view: 'past' } });
    expect(past.items.find((m) => m.id === missed.id)?.state).toBe('scheduled');
  });
});
