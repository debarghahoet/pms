// Dragging a person onto another in the org tree: which drops the tree takes, and the one waiting to be confirmed (MoveConfirm.tsx).
// It is a shortcut for "Change reporting line" in the row's menu, which stays, so it is offered only to someone who may write here.
import type { PilotOrgTreeResponse } from '@pms/contracts/api';
import type { TreeProps } from '@pms/ui';
import { useState } from 'react';
import { type MovePlan, planMove } from './treeModel.ts';

export interface DragToMove {
  /** The drop being confirmed. */
  moving: Extract<MovePlan, { ok: true }> | null;
  /** For the kit Tree: empty when nothing may be dragged. */
  drag: Pick<TreeProps, 'onRowDrop' | 'canDrop'>;
  close: () => void;
}

/** `fresh`: the tree on screen is the chosen department's, so it may be written to. */
export function useDragToMove(tree: PilotOrgTreeResponse | undefined, fresh: boolean, viewOnly: boolean): DragToMove {
  const [moving, setMoving] = useState<DragToMove['moving']>(null);
  const close = (): void => setMoving(null);
  if (tree === undefined || !tree.canManage || viewOnly) return { moving: null, drag: {}, close };
  return {
    moving,
    drag: {
      canDrop: (draggedKey, targetKey) => fresh && planMove(tree, draggedKey, targetKey).ok,
      onRowDrop: (draggedKey, targetKey) => {
        const plan = planMove(tree, draggedKey, targetKey);
        if (fresh && plan.ok) setMoving(plan);
      },
    },
    close,
  };
}
