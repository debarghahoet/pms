// Staging's generic names (pilot-staging-names.ts): by place in the tree, unreachable addresses, stable on a rerun.
import { describe, expect, it } from 'vitest';
import { genericNames, isGeneric, maskedCodes, type NamePerson } from './pilot-staging-names.ts';

const person = (id: string, departmentName: string | null, reports = 0, isHead = false, name = `Real ${id}`, email = `${id}@company.test`): NamePerson => ({
  id,
  name,
  email,
  departmentName,
  isHead,
  reports,
});

describe('generic names', () => {
  it('names the head, managers and members of each team, and people outside one, with unreachable addresses', () => {
    const out = genericNames([person('a', 'Ads & Marketing', 6, true), person('b', 'Ads & Marketing', 2), person('c', 'Ads & Marketing'), person('d', 'Tech & Engineering'), person('e', null, 3), person('f', null)]);
    expect(out.map((r) => [r.id, r.name, r.email])).toEqual([
      ['a', 'Marketing Head', 'marketing.head@example.test'],
      ['b', 'Marketing Manager 01', 'marketing.manager.01@example.test'],
      ['c', 'Marketing Member 01', 'marketing.member.01@example.test'],
      ['d', 'Tech Member 01', 'tech.member.01@example.test'],
      ['e', 'Manager 01', 'manager.01@example.test'],
      ['f', 'Person 01', 'person.01@example.test'],
    ]);
    expect(out.every((r) => isGeneric({ name: r.name, email: r.email }))).toBe(true);
  });

  it('keeps the names already given and numbers only the new people after them', () => {
    const kept = person('a', 'Product', 0, false, 'Product Member 01', 'product.member.01@example.test');
    expect(genericNames([kept, person('b', 'Product'), person('c', 'Product')]).map((r) => r.name)).toEqual(['Product Member 02', 'Product Member 03']);
  });

  it('numbers a second head of the same team rather than repeating the name', () => {
    expect(genericNames([person('a', 'Product', 2, true), person('b', 'Product', 1, true)]).map((r) => r.name)).toEqual(['Product Head', 'Product Head 01']);
  });

  it('treats a real-looking name or a reachable address as not yet generic', () => {
    expect(isGeneric({ name: 'Product Member 01', email: 'someone@company.test' })).toBe(false);
    expect(isGeneric({ name: 'Real Person', email: 'x@example.test' })).toBe(false);
    expect(isGeneric({ name: 'Real Person', email: 'real.person@company.test' })).toBe(false);
  });
});

describe('masked company codes', () => {
  it('replaces each code, keeps the masked ones on a rerun and gives newcomers the next free number', () => {
    const first = maskedCodes([{ id: 'b', code: 'SYN-2' }, { id: 'a', code: 'SYN-1' }, { id: 'c', code: null }], []);
    expect(first).toEqual([{ id: 'a', code: 'STG-0001' }, { id: 'b', code: 'STG-0002' }]);
    expect(maskedCodes([{ id: 'a', code: 'STG-0001' }, { id: 'b', code: 'STG-0002' }], [])).toEqual([]);
    // a number held by anyone, linked or not, is not given again
    expect(maskedCodes([{ id: 'a', code: 'STG-0001' }, { id: 'd', code: 'SYN-4' }], ['STG-0001', 'STG-0007'])).toEqual([{ id: 'd', code: 'STG-0008' }]);
  });
});
