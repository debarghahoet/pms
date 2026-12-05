import { describe, expect, it } from 'vitest';
import { AccessMode, Role, SessionVia, SignedInStatus } from './api/access.ts';
import * as lists from './enums.ts';

describe('Enumerations (LL-07)', () => {
  it('declares each list once, with values and no repeats', () => {
    for (const [name, values] of Object.entries(lists)) {
      expect(values.length, name).toBeGreaterThan(0);
      expect(new Set(values).size, name).toBe(values.length);
    }
  });

  it("generates the API's zod enums from the lists", () => {
    expect(Role.options).toEqual([...lists.ROLE]);
    expect(AccessMode.options).toEqual([...lists.ACCESS_MODE]);
    expect(SessionVia.options).toEqual([...lists.SESSION_VIA]);
    expect(SignedInStatus.options).toEqual(['active', 'on_notice']);
  });
});
