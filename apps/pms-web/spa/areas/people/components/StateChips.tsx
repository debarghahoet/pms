import type { WsPeopleState } from '@pms/contracts/api';
import { StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { ChipRow } from './frames.tsx';

const STATE_TONE: Readonly<Record<WsPeopleState, StatusTone>> = { invited: 'info', active: 'positive', deactivated: 'neutral' };
const STATE_ICON = { invited: 'info', active: 'check-circle', deactivated: 'circle-slash' } as const;

/** A person's state as a chip: always a word, the tone and the shape only support it. */
export function StateChip({ state }: { state: WsPeopleState }): ReactNode {
  return (
    <StatusChip tone={STATE_TONE[state]} icon={STATE_ICON[state]}>
      {PEOPLE.admin.states[state]}
    </StatusChip>
  );
}

/** A person's state, and "Admin" beside it for an admin. */
export function StateChips({ state, isAdmin }: { state: WsPeopleState; isAdmin: boolean }): ReactNode {
  return (
    <ChipRow>
      <StateChip state={state} />
      {isAdmin ? <StatusChip tone="info">{PEOPLE.admin.adminChip}</StatusChip> : null}
    </ChipRow>
  );
}
