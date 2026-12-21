// @vitest-environment node
// A Keka row says plain words, by status and kind, never the server's summary or its machine flags.
import type { PilotKekaEventItem } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { fakeId } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { kekaWords, visibleEvents } from './kekaWords.ts';

const W = PEOPLE.tree.keka;
const item = (n: number, status: PilotKekaEventItem['status'], details: Record<string, unknown>, summary = 'Person changed: applied manager; needs a look: department_unmatched, manager_cycle.'): PilotKekaEventItem => ({
  id: fakeId(n),
  eventId: `e${n}`,
  eventType: 'employee.updated',
  hrSystemId: 'K-1',
  status,
  summary,
  details,
  receivedAt: '2026-12-01T05:30:00.000Z',
  processedAt: '2026-12-01T05:30:00.000Z',
});

describe('the Keka card words', () => {
  it('never shows the server summary or a machine flag', () => {
    const review = kekaWords(item(1, 'needs_review', { kind: 'updated', flags: ['department_unmatched', 'manager_cycle'] }));
    expect(review).toBe(`${W.kinds.updated}: ${W.flags.department_unmatched} ${W.flags.manager_cycle}`);
    expect(review).not.toMatch(/_|needs a look/);
    expect(kekaWords(item(2, 'skipped_override', { kind: 'updated' }))).toBe(`${W.kinds.updated}: ${W.skipped}`);
    expect(kekaWords(item(3, 'applied', { kind: 'added' }))).toBe(`${W.kinds.added}: ${W.applied.added}`);
    expect(kekaWords(item(4, 'failed', {}))).toBe(`${W.other}: ${W.notApplied}`);
  });

  it('labels an update the site does not act on as ignored, with its Keka type', () => {
    expect(kekaWords({ ...item(5, 'applied', { ignored: true }), eventType: 'employee.promoted' })).toBe(W.ignored('employee.promoted'));
  });

  it('leaves out a row that was tried again', () => {
    const rows = [item(7, 'applied', { replayOf: fakeId(6) }), item(6, 'failed', {})];
    expect(visibleEvents(rows).map((row) => row.id)).toEqual([fakeId(7)]);
  });
});
