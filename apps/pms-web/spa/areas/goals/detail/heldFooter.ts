// The goal drawer's footer while the goal is read: the buttons the loaded footer will have, held, so none arrives into a moving row. The goal's row
// in a list the page already read says which, where the rules make it certain (read.ts's `can`): a goal waiting for this person's decision (it is in
// their approvals), or an individual goal that is this person's own, by its state. For any other row, and for an address opened without the
// lists, nothing is known: the footer holds Close alone, which leads at the start edge and never moves (DrawerFooter), and the actions arrive.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';

/** The footer's buttons after Close, in the order the loaded footer draws them. */
export type HeldButton = 'more' | 'edit' | 'return' | 'approve' | 'submit';

type Row = Pick<WsOkrObjectiveSummary, 'level' | 'state' | 'approvalState'> & { owner: { id: string } };

/**
 * The buttons to hold for a goal's row, or null when the row does not say.
 * `waitingForMe`: the row is in the list of goals waiting for this person's decision, which are exactly the ones they may approve or return.
 */
export function heldButtonsOf(row: Row | undefined, me: string, waitingForMe: boolean): readonly HeldButton[] | null {
  if (row === undefined || row.level !== 'individual') return null;
  const mine = row.owner.id === me;
  // someone else's goal in my approvals: Return and Approve (a draft that waits is not theirs to withdraw or edit)
  if (waitingForMe) return mine ? null : ['return', 'approve'];
  if (!mine) return null;
  switch (row.state) {
    case 'draft':
      return row.approvalState === 'submitted' ? ['more'] : ['more', 'edit', 'submit'];
    case 'active':
      return ['more', 'edit'];
    case 'closed':
      return ['more'];
    default:
      return null;
  }
}
