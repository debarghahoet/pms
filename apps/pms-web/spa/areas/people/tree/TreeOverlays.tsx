// The tree's drawers (their keys are in the address) and the two confirmations. Each waits for the chosen department's own tree.
import type { PilotOrgMemberNode, PilotOrgTreeResponse, PilotOrgUnitNode, PilotPosition } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import type { useSearchOverlay } from '../../../shared/overlay.ts';
import { AssignDrawer } from './AssignDrawer.tsx';
import { MoveConfirm } from './MoveConfirm.tsx';
import { PodDrawer } from './PodDrawer.tsx';
import { PositionDrawer } from './PositionDrawer.tsx';
import { RemovePodConfirm } from './RemovePodConfirm.tsx';
import { DeactivateConfirm } from './TreeConfirms.tsx';
import type { MovePlan } from './treeModel.ts';

type Overlay = ReturnType<typeof useSearchOverlay>;

export interface TreeOverlaysProps {
  tree: PilotOrgTreeResponse;
  /** The tree is the chosen department's, not the last one's still on screen. */
  fresh: boolean;
  positions: readonly PilotPosition[] | undefined;
  pod: Overlay;
  position: Overlay;
  assign: Overlay;
  deactivating: PilotOrgMemberNode | null;
  removing: PilotOrgUnitNode | null;
  /** The drop waiting to be confirmed. */
  moving: Extract<MovePlan, { ok: true }> | null;
  onDeactivated: () => void;
  onRemoved: () => void;
  onMoveClose: () => void;
}

export function TreeOverlays({ tree, fresh, positions, pod, position, assign, deactivating, removing, moving, onDeactivated, onRemoved, onMoveClose }: TreeOverlaysProps): ReactNode {
  return (
    <>
      <PodDrawer isOpen={fresh && pod.value !== undefined} value={pod.value} tree={tree} onClose={pod.close} />
      <PositionDrawer isOpen={fresh && position.value !== undefined} value={position.value} tree={tree} positions={positions} onClose={position.close} />
      <AssignDrawer isOpen={fresh && assign.value !== undefined} value={assign.value} tree={tree} onClose={assign.close} />
      <DeactivateConfirm member={deactivating} tree={tree} onClose={onDeactivated} />
      <RemovePodConfirm pod={removing} tree={tree} onClose={onRemoved} />
      <MoveConfirm move={moving} tree={tree} onClose={onMoveClose} />
    </>
  );
}
