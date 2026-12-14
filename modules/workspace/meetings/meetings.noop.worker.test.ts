// A meeting write that matches nothing leaves no history behind. Each case lets a rival request change the meeting, an item
// or a note after the victim has read it and before the victim writes (withRivalBeforeWrite), so the victim's UPDATE or
// DELETE, which repeats the state it expects, matches no row. The answer is the one the endpoint always gave; the audit event
// and the change-log line are not made, and the rest of a series is not touched. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsMeetingItem, WsMeetingSummary } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, TODAY, withRivalBeforeWrite } from '../core/testkit.ts';
import { meetingsEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(meetingsEndpoints, id, await org.ctx(who), input);
const victim = async (who: TestPerson, rival: () => Promise<unknown>) => withRivalBeforeWrite(await org.ctx(who), rival);
const schedule = async (extra: Record<string, unknown> = {}): Promise<string> =>
  (await run<WsMeetingSummary>(org.managerA, 'API-242', { body: { participantId: org.reportA1.id, scheduledOn: TODAY, ...extra } })).id;
const eventsOf = async (id: string, field: string): Promise<number> =>
  (await rows<{ resource_ids_json: string; details_json: string }>(`SELECT resource_ids_json, details_json FROM audit_event WHERE action = 'meeting.write'`)).filter(
    (e) => e.resource_ids_json.includes(id) && e.details_json.includes(`"${field}"`),
  ).length;
const linesOf = async (id: string, action: string): Promise<number> => (await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = ?2`, id, action)).length;

describe('completing, cancelling or moving a meeting that another request just changed', () => {
  it('completes once: one line, one event, and no second next meeting in a series', async () => {
    const id = await schedule({ cadence: 'weekly' });
    const series = (await rows<{ series_id: string }>(`SELECT series_id FROM ws_meeting WHERE id = ?1`, id))[0]!.series_id;
    const ctx = await victim(org.managerA, () => run(org.reportA1, 'API-246', { params: { id } }));
    await expect(call(meetingsEndpoints, 'API-246', ctx, { params: { id } })).resolves.toMatchObject({ changed: 1 });
    expect(await linesOf(id, 'completed')).toBe(1);
    expect(await eventsOf(id, 'completed_at')).toBe(1);
    expect(await rows(`SELECT id FROM ws_meeting WHERE series_id = ?1`, series)).toHaveLength(2); // the meeting, and the one that follows it
  });

  it('cancels once: one line and one event', async () => {
    const id = await schedule();
    const ctx = await victim(org.managerA, () => run(org.reportA1, 'API-245', { params: { id }, body: { scope: 'this' } }));
    await expect(call(meetingsEndpoints, 'API-245', ctx, { params: { id }, body: { scope: 'this' } })).resolves.toMatchObject({ changed: 1 });
    expect(await linesOf(id, 'cancelled')).toBe(1);
    expect(await eventsOf(id, 'state')).toBe(1);
  });

  it('is not moved once cancelled: no line, no event, and the date stays', async () => {
    const id = await schedule();
    const ctx = await victim(org.managerA, () => run(org.reportA1, 'API-245', { params: { id }, body: { scope: 'this' } }));
    await expect(call(meetingsEndpoints, 'API-244', ctx, { params: { id }, body: { scheduledOn: '2026-12-12', startTime: '10:00', scope: 'this' } })).resolves.toMatchObject({ changed: 1 });
    expect(await linesOf(id, 'rescheduled')).toBe(0);
    expect(await eventsOf(id, 'scheduled_on')).toBe(1); // the meeting's creation, not a move
    expect(await rows(`SELECT scheduled_on, state FROM ws_meeting WHERE id = ?1`, id)).toEqual([{ scheduled_on: TODAY, state: 'cancelled' }]);
  });
});

describe('an item changed or removed after another request removed it', () => {
  const item = async (meeting: string) => run<WsMeetingItem>(org.managerA, 'API-247', { params: { id: meeting }, body: { kind: 'action_item', text: 'Send the notes', ownerId: org.managerA.id } });

  it('leaves no event for a change that matched no item', async () => {
    const meeting = await schedule();
    const added = await item(meeting);
    const ctx = await victim(org.reportA1, () => run(org.managerA, 'API-249', { params: { id: meeting, itemId: added.id } }));
    await expect(call(meetingsEndpoints, 'API-248', ctx, { params: { id: meeting, itemId: added.id }, body: { done: true } })).resolves.toMatchObject({ id: added.id });
    expect(await eventsOf(added.id, 'done')).toBe(0);
  });

  it('leaves one event for an item removed twice', async () => {
    const meeting = await schedule();
    const added = await item(meeting);
    const ctx = await victim(org.managerA, () => run(org.managerA, 'API-249', { params: { id: meeting, itemId: added.id } }));
    await expect(call(meetingsEndpoints, 'API-249', ctx, { params: { id: meeting, itemId: added.id } })).resolves.toEqual({ id: added.id });
    expect(await eventsOf(added.id, 'removed')).toBe(1);
  });
});

describe('a note saved or removed at the same moment as another save', () => {
  const save = (who: TestPerson, meeting: string, text: string) => () => run(who, 'API-251', { params: { id: meeting }, body: { visibility: 'shared', body: text } });

  it('never makes a second note: a first save that lost a race replaces the one that won, and answers as before', async () => {
    const meeting = await schedule();
    const ctx = await victim(org.managerA, save(org.managerA, meeting, 'First'));
    await expect(call(meetingsEndpoints, 'API-251', ctx, { params: { id: meeting }, body: { visibility: 'shared', body: 'Second' } })).resolves.toMatchObject({
      note: { body: 'Second', visibility: 'shared' },
    });
    expect(await rows(`SELECT id FROM ws_meeting_note WHERE meeting_id = ?1 AND author_person_id = ?2`, meeting, org.managerA.id)).toHaveLength(1);
    // the note holds the second text: reading it back opens under the stored note's own id
    const read = await run<{ content: { notes: { body: string }[] } }>(org.managerA, 'API-243', { params: { id: meeting } });
    expect(read.content.notes.map((n) => n.body)).toEqual(['Second']);
  });

  it('stores a save whose note was removed at that moment, as a new note', async () => {
    const meeting = await schedule();
    await save(org.managerA, meeting, 'First')();
    const ctx = await victim(org.managerA, save(org.managerA, meeting, ''));
    await expect(call(meetingsEndpoints, 'API-251', ctx, { params: { id: meeting }, body: { visibility: 'shared', body: 'Second' } })).resolves.toMatchObject({ note: { body: 'Second' } });
    const read = await run<{ content: { notes: { body: string }[] } }>(org.managerA, 'API-243', { params: { id: meeting } });
    expect(read.content.notes.map((n) => n.body)).toEqual(['Second']);
  });

  it('leaves one event for a note removed twice', async () => {
    const meeting = await schedule();
    await save(org.managerA, meeting, 'First')();
    const note = (await rows<{ id: string }>(`SELECT id FROM ws_meeting_note WHERE meeting_id = ?1`, meeting))[0]!.id;
    const ctx = await victim(org.managerA, save(org.managerA, meeting, ''));
    await expect(call(meetingsEndpoints, 'API-251', ctx, { params: { id: meeting }, body: { visibility: 'shared', body: '' } })).resolves.toEqual({ note: null });
    expect(await eventsOf(note, 'body')).toBe(2); // the save, and the one removal
  });
});
