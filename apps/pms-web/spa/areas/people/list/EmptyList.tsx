import { Button, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';

export interface EmptyListProps {
  /** A filter narrows the list: it is empty because nothing matches, not because nobody is there. */
  filtered: boolean;
  noMatch: { title: string; body: string };
  empty: { title: string; body: string };
  onClear: () => void;
  /** The one action that fills an empty list; none when the person cannot add people. */
  add?: { label: string; onPress: () => void; disabledReasonId?: string };
}

/**
 * What an empty list says and offers: nothing matches (clear the filters), or nobody is there yet (add the first). It sits in
 * the table's card, which has an `<h2>` heading under the page's `<h1>`, so its title is an `<h3>`. A quiet action: the page's
 * one filled button is in its header.
 */
export function EmptyList({ filtered, noMatch, empty, onClear, add }: EmptyListProps): ReactNode {
  if (filtered) {
    return (
      <EmptyState title={noMatch.title} headingLevel={3} action={<Button onPress={onClear}>{PEOPLE.filters.clear}</Button>}>
        {noMatch.body}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title={empty.title}
      headingLevel={3}
      action={
        add === undefined ? null : (
          <Button {...(add.disabledReasonId === undefined ? {} : { disabledReasonId: add.disabledReasonId })} onPress={add.onPress}>
            {add.label}
          </Button>
        )
      }
    >
      {empty.body}
    </EmptyState>
  );
}
