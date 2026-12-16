// The target drawer's footer while the target is read: the buttons the loaded footer will have, held, so none arrives into a moving row. The target's
// row in the list already read says which, with who is asking (read in API-223: `canEdit` is a manager's or an admin's, `canEnter` anyone with a basis
// to see it). Someone's own target is edited by an admin only; anyone else's that this person can see is theirs to edit, as a manager or an admin.
// Entries are taken once the period has begun and while the target is active (`takesEntries`, as the loaded drawer decides). With no row (an address
// opened without the list) nothing is known: Close alone, which leads at the start edge and never moves.
import type { WsTarget } from '@pms/contracts/api';
import { takesEntries } from '../model.ts';

export interface HeldDetailsButtons {
  /** Archive and Edit. */
  change: boolean;
  /** Add entry. */
  enter: boolean;
}

export function heldDetailsButtons(row: (Pick<WsTarget, 'state' | 'periodFrom'> & { subject: { id: string } }) | undefined, me: string, isAdmin: boolean, today: string): HeldDetailsButtons | null {
  if (row === undefined) return null;
  const mayEdit = row.subject.id !== me || isAdmin;
  return { change: mayEdit && row.state === 'active', enter: takesEntries(row, today) };
}
