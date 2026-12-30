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
interface Markers {
  signInRow?: boolean;
  problems?: readonly string[];
  kekaCheck?: readonly string[];
}
const drawn = (more: Markers = {}): { terms: (string | null)[]; values: (string | null)[] } => {
  const { container, unmount } = render(createElement(PersonBodySkeleton, { admin: true, ...more }));
  const out = { terms: [...container.querySelectorAll('dt')].map((dt) => dt.textContent), values: [...container.querySelectorAll('dd')].map((dd) => dd.textContent) };
  unmount();
  return out;
};
const items = (more: Markers = {}, listed = false) =>
  adminItems(adminRow(2, 'Tech Engineer A', more.signInRow === true ? { canSignIn: false } : {}), 'drawer', more.kekaCheck ?? [], more.problems ?? [], listed);
const loaded = (more: Markers = {}): string[] => [words.department, words.manager, words.reports, ...items(more).map((item) => item.term)];

describe("a person's details skeleton", () => {
  it('has the loaded rows for a person with nothing open', () => {
    expect(drawn().terms).toEqual(loaded());
  });

  it('has each marker row, in the loaded order and with the loaded words, so it is as many lines high', () => {
    const all = { signInRow: true, problems: ['A synthetic refusal, long enough to wrap over more than one line.'], kekaCheck: ['Synthetic mismatch.'] };
    for (const more of [all, { signInRow: true }, { problems: all.problems }, { kekaCheck: all.kekaCheck }]) {
      expect(drawn(more).terms).toEqual(loaded(more));
      for (const item of items(more).filter((i) => ([words.signIn, words.signInProblem, words.kekaCheck] as string[]).includes(i.term as string))) {
        expect(drawn(more).values).toContain(item.value);
      }
    }
  });

  it('keeps the Sign-in row while the admin read is on its way, for a person the list says cannot sign in', () => {
    expect(adminItems(null, 'drawer', [], [], true).map((item) => item.term)).toContain(words.signIn);
    expect(adminItems(null, 'drawer').map((item) => item.term)).not.toContain(words.signIn);
  });
});
