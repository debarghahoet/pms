import { PEOPLE } from '../copy.ts';

export interface EmptyListProps {
  /** A filter narrows the list: it is empty because nothing matches, not because nobody is there. */
  filtered: boolean;
  noMatch: { title: string; body: string };
  empty: { title: string; body: string };
  onClear: () => void;
  /** The one action that fills an empty list; none when the person cannot add people (or while viewing as someone, which cannot write). */
  add?: { label: string; onPress: () => void } | undefined;
}

/**
 * What an empty list says and offers, as the kit's EmptyCard takes it: one muted line (the title, then why), and at most one quiet
 * button: clear the filters when nothing matches, or add the first person when nobody is there yet.
 */
export function emptyCardOf({ filtered, noMatch, empty, onClear, add }: EmptyListProps): { message: string; action?: { label: string; onPress: () => void } } {
  const said = filtered ? noMatch : empty;
  const message = `${said.title}. ${said.body}`;
  if (filtered) return { message, action: { label: PEOPLE.filters.clear, onPress: onClear } };
  return add === undefined ? { message } : { message, action: add };
}
