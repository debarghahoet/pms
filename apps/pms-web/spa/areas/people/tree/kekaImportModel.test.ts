import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../copy.ts';
import { hasImportWork, kekaRows, resultLine, scopeChanged } from './kekaImportModel.ts';

const W = PEOPLE.tree.kekaImport;
const result = { created: 0, linked: 0, updated: 0, unchanged: 0, review: 0, failed: 0, items: [], truncated: false };

describe('the Keka import words', () => {
  it('names only what happened, and agrees with the number', () => {
    expect(resultLine({ ...result, created: 84, updated: 3, review: 2 })).toBe('Added 84, updated 3, 2 need a look');
    expect(resultLine({ ...result, review: 1, failed: 2 })).toBe('1 needs a look, 2 failed');
    expect(resultLine({ ...result, linked: 1, unchanged: 80 })).toBe('Linked 1');
    expect(resultLine({ ...result, unchanged: 87 })).toBe(W.result.nothing);
  });

  it('leaves the unchanged out, keys a record with no id by its place, and words a row with no name', () => {
    const rows = kekaRows([
      { hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'unchanged', changes: [], flags: [] },
      { hrSystemId: '', displayName: '', action: 'skip', changes: [], flags: ['unreadable'] },
      { hrSystemId: '', displayName: '', action: 'skip', changes: [], flags: [] },
    ]);
    expect(rows.map((row) => [row.name, row.note])).toEqual([
      [W.noName, W.flags.unreadable],
      [W.noName, W.otherFlag],
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it('never leaves a row of an import that needs a look or failed without a note', () => {
    const failed = { hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'create' as const, changes: [], flags: [] };
    expect(kekaRows([failed], W.notFinished)[0]?.note).toBe(W.notFinished);
    // the server sends a failed write as `review` with the flag `failed`, and a refused new person with provisionPerson's reason
    const flagged = (flag: string) => ({ hrSystemId: 'b', displayName: 'Tech Engineer B', action: 'review' as const, changes: [], flags: [flag] });
    expect(kekaRows([flagged('failed')], W.notFinished)[0]?.note).toBe(W.flags.failed);
    expect(kekaRows([flagged('email_domain_not_allowed')], W.notFinished)[0]?.note).toBe(W.flags.email_domain_not_allowed);
  });

  it('has work to do for a flagged person the import still adds, and none for one it only reports', () => {
    const people = { inKeka: 1, create: 0, link: 0, update: 0, unchanged: 0, review: 1, skip: 0 };
    const row = (flags: string[], changes: ('department' | 'manager')[] = []) => ({ hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'review' as const, changes, flags });
    expect(hasImportWork({ people, items: [row(['manager_unmatched'])] })).toBe(true);
    expect(hasImportWork({ people, items: [row(['left_pilot_scope']), row(['rehire', 'unreadable'])] })).toBe(false);
    // a manager set by hand is flagged on every check: alone it is no work, beside a department Keka moves it is
    expect(hasImportWork({ people, items: [row(['override_manager'])] })).toBe(false);
    expect(hasImportWork({ people, items: [row(['override_manager'], ['department'])] })).toBe(true);
    expect(hasImportWork({ people: { ...people, review: 0, link: 1 }, items: [] })).toBe(true);
    expect(hasImportWork({ people: { ...people, review: 0 }, items: [] })).toBe(false);
  });

  it('knows when the ticks differ from what is saved, in any order', () => {
    expect(scopeChanged(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(scopeChanged(['a'], ['a', 'b'])).toBe(true);
    expect(scopeChanged(['a', 'c'], ['a', 'b'])).toBe(true);
  });
});
