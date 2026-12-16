// The footer the response drawer holds while the request is read: the boxes the loaded drawer will have, so nothing moves when it arrives.
// The request's row in the To-give list (already read for the page behind) says which: its questions (four or fewer are one part, the send
// alone; more come a part at a time, with Previous and Next), whether the reviewer has answered (the send is the update, with no Decline)
// or declined (no Decline), and whether the request is still open (if not, the drawer is a notice with Close alone). A request with no row (one
// beyond the list's first 200, opened by an address) is never guessed at: the drawer opens once the request has loaded (RespondDrawer.tsx).
import type { WsFeedbackToGive } from '@pms/contracts/api';
import { comesInParts } from '../../_kit/StepBody.tsx';

export type HeldFooter =
  /** The request is not open: a message and Close. */
  | { kind: 'notice' }
  /** A form: in parts or whole, the send's word (`update` once answered), and Decline only until the reviewer has answered or declined. */
  | { kind: 'form'; steps: boolean; update: boolean; decline: boolean };

/** The footer to hold for a request, from its To-give row. */
export function heldFooterOf(row: Pick<WsFeedbackToGive, 'state' | 'requestState' | 'questionCount'>): HeldFooter {
  if (row.requestState !== 'open') return { kind: 'notice' };
  return { kind: 'form', steps: comesInParts(row.questionCount), update: row.state === 'submitted', decline: row.state === 'pending' };
}
