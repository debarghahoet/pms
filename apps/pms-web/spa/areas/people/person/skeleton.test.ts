// @vitest-environment happy-dom
// The drawer's skeleton has the loaded details' rows, by the same terms in the same order, the pilot's marker rows (Sign-in, Sign-in
// problem, Keka check) included when the person is known to have them, so nothing moves when the values arrive. Synthetic data only.
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../copy.ts';
import { adminRow } from '../fixtures.ts';
import { adminItems } from './PersonBody.tsx';
import { PersonBodySkeleton } from './PersonBodySkeleton.tsx';

const words = PEOPLE.details;
const termsDrawn = (kekaRow: boolean, more: { signInRow?: boolean; problemRow?: boolean } = {}): (string | null)[] => {
  const { container, unmount } = render(createElement(PersonBodySkeleton, { admin: true, kekaRow, ...more }));
  const terms = [...container.querySelectorAll('dt')].map((dt) => dt.textContent);
  unmount();
  return terms;
};
const loaded = (kekaCheck: readonly string[], problems: readonly string[] = [], canSignIn?: boolean): string[] => [
  words.department,
  words.manager,
  words.reports,
  ...adminItems(adminRow(2, 'Tech Engineer A', canSignIn === undefined ? {} : { canSignIn }), 'drawer', kekaCheck, problems).map((item) => item.term),
];

describe("a person's details skeleton", () => {
  it('has the loaded rows for a person with nothing open in Keka', () => {
    expect(termsDrawn(false)).toEqual(loaded([]));
  });

  it('has the Keka check row, where the loaded details have it, for a person known to have one', () => {
    expect(termsDrawn(true)).toEqual(loaded(['Synthetic mismatch.']));
    expect(termsDrawn(true)).toContain(words.kekaCheck);
  });

  it("has the Sign-in and Sign-in problem rows, in the loaded order, for a person known not to sign in and to have a refused sign-in", () => {
    expect(termsDrawn(true, { signInRow: true, problemRow: true })).toEqual(loaded(['Synthetic mismatch.'], ['Synthetic refusal.'], false));
    expect(termsDrawn(false, { signInRow: true })).toEqual(loaded([], [], false));
    expect(termsDrawn(false, { problemRow: true })).toEqual(loaded([], ['Synthetic refusal.']));
  });
});
