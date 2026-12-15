// The footer the response drawer holds while the request is read: the boxes the loaded drawer will have, so nothing moves when it arrives.
// The request's row in the To-give list (already read for the page behind) says which: its questions (four or fewer are one part, the send
// alone; more come a part at a time, with Previous and Next), whether the reviewer has answered (the send is the update, with no Decline)
// or declined (no Decline), and whether the request is still open (if not, the drawer is a notice with Close alone). Without that row (an
// address opened with the lists not read) it is the shape the last form had in this session: stepped, the first time, as the workspace's
// default set (six) is.
import type { WsFeedbackToGive } from '@pms/contracts/api';
import { comesInParts } from '../../_kit/StepBody.tsx';

let stepped = true;

export const expectsSteps = (): boolean => stepped;
export const rememberSteps = (next: boolean): void => {
  stepped = next;
};

export type HeldFooter =
  /** The request is not open: a message and Close. */
  | { kind: 'notice' }
  /** A form: in parts or whole, the send's word (`update` once answered), and Decline only until the reviewer has answered or declined. */
  | { kind: 'form'; steps: boolean; update: boolean; decline: boolean };

/** The footer to hold for a request, from its To-give row, or the remembered shape when the row is not known. */
export function heldFooterOf(row: Pick<WsFeedbackToGive, 'state' | 'requestState' | 'questionCount'> | undefined): HeldFooter {
  if (row === undefined) return { kind: 'form', steps: expectsSteps(), update: false, decline: true };
  if (row.requestState !== 'open') return { kind: 'notice' };
  return { kind: 'form', steps: comesInParts(row.questionCount), update: row.state === 'submitted', decline: row.state === 'pending' };
}
