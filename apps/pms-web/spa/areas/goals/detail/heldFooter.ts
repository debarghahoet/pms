// The goal drawer's footer while the goal is read: the buttons the loaded footer will have, held, so none arrives into a moving row. The goal's row
// says which: every row of a list (and every goal a goal's read names: its aligned goals, its parent and the chain above it) carries `can`, what the signed-in person may do with it, worked out
// by the same rule as the goal's own read (modules/workspace/okr/data.ts `rowCan`), so the held footer is the loaded footer. Only an address
// opened without any row to read it from (the route's loader reads the goal itself then, so the drawer finds it read) leaves nothing known:
// the footer holds Close alone, which leads at the start edge and never moves (DrawerFooter), and the actions arrive.
import type { WsOkrObjectiveDetail, WsOkrObjectiveRow } from '@pms/contracts/api';

/** The footer's buttons after Close, in the order the loaded footer draws them. */
export type HeldButton = 'more' | 'edit' | 'return' | 'approve' | 'submit';

/** The buttons to hold for a goal's row, in the loaded footer's order, or null when there is no row to say. */
export function heldButtonsOf(row: Pick<WsOkrObjectiveRow, 'can'> | undefined): readonly HeldButton[] | null {
  if (row === undefined) return null;
  const { can } = row;
  return [...(can.changeState ? (['more'] as const) : []), ...(can.edit ? (['edit'] as const) : []), ...(can.decide ? (['return', 'approve'] as const) : []), ...(can.submit ? (['submit'] as const) : [])];
}

/** What the held footer needs of a goal: its title for the drawer's heading and `can` for its buttons. */
export type HeldRow = Pick<WsOkrObjectiveRow, 'title' | 'can'>;

/**
 * A goal's row: in the lists the page has read, or else among the goals a goal already read names (the drawer's hop to an aligned goal, its
 * parent or one above it, which no list need hold). Undefined when neither says; the caller's own read of the goal arrives instead.
 */
export function rowOf(id: string | undefined, lists: readonly (readonly WsOkrObjectiveRow[])[], read: readonly (WsOkrObjectiveDetail | undefined)[]): HeldRow | undefined {
  if (id === undefined) return undefined;
  for (const list of lists) {
    const found = list.find((row) => row.id === id);
    if (found !== undefined) return found;
  }
  for (const detail of read) {
    if (detail === undefined) continue;
    const found = detail.children.find((row) => row.id === id) ?? (detail.parent?.id === id ? detail.parent : undefined) ?? detail.ancestors.find((goal) => goal.id === id);
    if (found !== undefined) return found;
  }
  return undefined;
}
