import { PEOPLE } from '../copy.ts';

export interface EmptyListProps {
  /** A filter narrows the list: it is empty because nothing matches, not because nobody is there. */
  filtered: boolean;
  /** One sentence each. */
  noMatch: string;
  empty: string;
  onClear: () => void;
}

/**
 * What an empty list says and offers, as the kit's EmptyCard takes it: one muted sentence, and one quiet button only when filters
 * are what empties it (clear them). With nobody there the page header already offers "Add person", so the card has no button.
 */
export function emptyCardOf({ filtered, noMatch, empty, onClear }: EmptyListProps): { message: string; action?: { label: string; onPress: () => void } } {
  if (filtered) return { message: noMatch, action: { label: PEOPLE.filters.clear, onPress: onClear } };
  return { message: empty };
}
