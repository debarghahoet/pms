import type { WsPeopleState } from '@pms/contracts/api';
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip as Chip } from '../../../shared/status/StateChip.tsx';
import { PEOPLE } from '../copy.ts';
import { ChipRow } from './frames.tsx';

/** A person's state as a chip: always a word, the family's colour and shape only support it. */
export function StateChip({ state }: { state: WsPeopleState }): ReactNode {
  return (
    <Chip kind="person" state={state}>
      {PEOPLE.admin.states[state]}
    </Chip>
  );
}

/** A person's state, and "Admin" beside it for an admin. */
export function StateChips({ state, isAdmin }: { state: WsPeopleState; isAdmin: boolean }): ReactNode {
  return (
    <ChipRow>
      <StateChip state={state} />
      {isAdmin ? <StatusChip>{PEOPLE.admin.adminChip}</StatusChip> : null}
    </ChipRow>
  );
}
