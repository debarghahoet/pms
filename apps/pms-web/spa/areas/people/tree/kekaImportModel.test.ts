import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../copy.ts';
import { hasImportWork, importCount, kekaRows, resultLine, scopeChanged } from './kekaImportModel.ts';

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
      { hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'unchanged', changes: [], flags: [], writes: false },
      { hrSystemId: '', displayName: '', action: 'skip', changes: [], flags: ['unreadable'], writes: false },
      { hrSystemId: '', displayName: '', action: 'skip', changes: [], flags: [], writes: false },
    ]);
    expect(rows.map((row) => [row.name, row.note])).toEqual([
      [W.noName, W.flags.unreadable],
      [W.noName, W.otherFlag],
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it('never leaves a row of an import that needs a look or failed without a note', () => {
    const failed = { hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'create' as const, changes: [], flags: [], writes: false };
    expect(kekaRows([failed], W.notFinished)[0]?.note).toBe(W.notFinished);
    // the server sends a failed write as `review` with the flag `failed`, and a refused new person with provisionPerson's reason
    const flagged = (flag: string) => ({ hrSystemId: 'b', displayName: 'Tech Engineer B', action: 'review' as const, changes: [], flags: [flag], writes: false });
    expect(kekaRows([flagged('failed')], W.notFinished)[0]?.note).toBe(W.flags.failed);
    expect(kekaRows([flagged('email_domain_not_allowed')], W.notFinished)[0]?.note).toBe(W.flags.email_domain_not_allowed);
  });

  it('counts the rows the server says an import would write, whatever their flags', () => {
    const row = (flags: string[], writes: boolean) => ({ hrSystemId: 'a', displayName: 'Tech Engineer A', action: 'review' as const, changes: [], flags, writes });
    // a manager Keka names who isn't here stands on every check: once the person is in, it is no work
    expect(hasImportWork({ items: [row(['manager_unmatched'], false), row(['department_unreadable'], false), row(['manager_cycle'], false)] })).toBe(false);
    expect(importCount({ items: [row(['manager_unmatched'], true), row(['rehire'], false)] })).toBe(1);
  });

  it('knows when the ticks differ from what is saved, in any order', () => {
    expect(scopeChanged(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(scopeChanged(['a'], ['a', 'b'])).toBe(true);
    expect(scopeChanged(['a', 'c'], ['a', 'b'])).toBe(true);
  });
});
