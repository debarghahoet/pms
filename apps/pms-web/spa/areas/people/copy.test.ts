// The people area's words: the one "no value" placeholder is the em dash; the en dash is only for ranges.
import { describe, expect, it } from 'vitest';
import { PEOPLE } from './copy.ts';

describe('the placeholder for no value', () => {
  it('is the em dash, never the en dash', () => {
    expect(PEOPLE.admin.noInvitation.notInvited).toBe('—');
  });

  it('keeps the en dash for ranges only', () => {
    expect(PEOPLE.pager.shown(1, 25, 92)).toBe('1–25 of 92');
  });

  it('says every empty card in one sentence', () => {
    for (const text of [PEOPLE.directory.empty, PEOPLE.directory.noMatch, PEOPLE.admin.empty, PEOPLE.admin.noMatch, PEOPLE.departments.empty]) {
      expect(text.match(/[.!?]/g)).toHaveLength(1);
    }
  });
});
