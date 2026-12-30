// @vitest-environment happy-dom
// The drawer's skeleton has the loaded details' rows, by the same terms in the same order, the Keka check row included when the person is
// known to have one, so nothing moves when the values arrive. Synthetic data only.
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../copy.ts';
import { adminRow } from '../fixtures.ts';
import { adminItems } from './PersonBody.tsx';
import { PersonBodySkeleton } from './PersonBodySkeleton.tsx';

const words = PEOPLE.details;
const termsDrawn = (kekaRow: boolean): (string | null)[] => {
  const { container, unmount } = render(createElement(PersonBodySkeleton, { admin: true, kekaRow }));
  const terms = [...container.querySelectorAll('dt')].map((dt) => dt.textContent);
  unmount();
  return terms;
};
const loaded = (kekaCheck: readonly string[]): string[] => [words.department, words.manager, words.reports, ...adminItems(adminRow(2, 'Tech Engineer A'), 'drawer', kekaCheck).map((item) => item.term)];

describe("a person's details skeleton", () => {
  it('has the loaded rows for a person with nothing open in Keka', () => {
    expect(termsDrawn(false)).toEqual(loaded([]));
  });

  it('has the Keka check row, where the loaded details have it, for a person known to have one', () => {
    expect(termsDrawn(true)).toEqual(loaded(['Synthetic mismatch.']));
    expect(termsDrawn(true)).toContain(words.kekaCheck);
  });
});
