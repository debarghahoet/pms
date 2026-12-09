// A state as a chip: always its word, with the colour and shape of its family from the one `stateTone` map. A screen names the kind
// and the state and never a colour.
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { type StateKind, type StateOf, stateTone } from './stateTone.ts';

export interface StateChipProps<Kind extends StateKind> {
  kind: Kind;
  state: StateOf<Kind>;
  /** The state in words (from the area's copy). */
  children: ReactNode;
}

export function StateChip<Kind extends StateKind>({ kind, state, children }: StateChipProps<Kind>): ReactNode {
  return <StatusChip family={stateTone(kind, state)}>{children}</StatusChip>;
}
