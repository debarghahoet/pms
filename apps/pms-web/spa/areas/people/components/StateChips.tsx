import type { WS_INVITATION_SEND_STATE, WsPeopleState } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { StateChip as Chip } from '../../../shared/status/StateChip.tsx';
import { PEOPLE } from '../copy.ts';

/** A person's state as a chip: always a word, the family's colour and shape only support it. */
export function StateChip({ state }: { state: WsPeopleState }): ReactNode {
  return (
    <Chip kind="person" state={state}>
      {PEOPLE.admin.states[state]}
    </Chip>
  );
}

/** The invitation email's send state as a chip: sent, failed, or email not set up. */
export function SendChip({ state }: { state: (typeof WS_INVITATION_SEND_STATE)[number] }): ReactNode {
  return (
    <Chip kind="invitation" state={state}>
      {PEOPLE.admin.sendStates[state]}
    </Chip>
  );
}
