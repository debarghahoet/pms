// Where a quarter stands against today, and the one line a card with nothing in it says about it. A closed quarter reads in the past tense ("No goal
// progress was recorded in Q1 2026."), the running one as it always has ("No goal progress recorded yet."), and one that has not begun says so. Every
// Home and My team card that follows the quarter chosen takes its empty words from here, so no closed quarter says "yet".

export type PeriodState = 'past' | 'current' | 'future';

/** Whether quarter `key` (`2026-Q4`) is before, is, or is after the current quarter. Keys have four-digit years, so they order as text. */
export const periodState = (key: string, current: string): PeriodState => (key < current ? 'past' : key > current ? 'future' : 'current');

/** The key of the quarter that holds a business date (`2026-12-16` is `2026-Q4`). */
export const quarterKeyOf = (date: string): string => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

/** A quarter's words, from its key: "Q4 2026". */
export const quarterName = (key: string): string => `Q${key.slice(6)} ${key.slice(0, 4)}`;

/**
 * What a card says of a quarter with nothing in it: the running quarter's own words, a closed quarter's past words with its name, or for one that has not
 * begun the words `future` gives with its name (a screen where things can be set ahead of time, like goals), else that it has not started.
 */
export function periodLine(
  state: PeriodState,
  name: string,
  words: { readonly current: string; readonly past: (name: string) => string; readonly future?: (name: string) => string },
): string {
  if (state === 'future') return words.future === undefined ? `${name} has not started.` : words.future(name);
  return state === 'past' ? words.past(name) : words.current;
}
