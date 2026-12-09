// Every overlay of the targets page: the target's drawer, the entry dialog, the create drawer and the archive confirmation.
// The page loads this file's chunk on its own (./OverlayBoundary.tsx), so none of it is in the first screen.
import type { WsTarget } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { TargetDrawer } from '../detail/TargetDrawer.tsx';
import { ArchiveDialog } from '../forms/ArchiveDialog.tsx';
import { CreateTargetDrawer } from '../forms/CreateTargetDrawer.tsx';
import { EntryDialog } from '../forms/EntryDialog.tsx';
import type { TargetsMode } from '../model.ts';
import type { Overlays } from './useOverlays.ts';

export interface OverlaySetProps {
  overlays: Overlays;
  /** The target in the URL (`?target=`), or undefined when its drawer is closed. */
  targetId: string | undefined;
  mode: TargetsMode | undefined;
  /** The list's row for the target in the URL, which names the drawer before its own read arrives. */
  summary: WsTarget | undefined;
  viewOnly: boolean;
  onDrawerOpenChange: (isOpen: boolean) => void;
  onMode: (mode: TargetsMode | undefined) => void;
}

export function OverlaySet({ overlays, targetId, mode, summary, viewOnly, onDrawerOpenChange, onMode }: OverlaySetProps): ReactNode {
  const { entering, creating, archiving } = overlays;
  return (
    <>
      <TargetDrawer id={targetId} mode={mode} summary={summary} viewOnly={viewOnly} onOpenChange={onDrawerOpenChange} onMode={onMode} onArchive={overlays.openArchive} />
      {entering ? <EntryDialog targets={entering.targets} initialId={entering.initialId} viewOnly={viewOnly} onClose={overlays.closeEntry} /> : null}
      {creating ? <CreateTargetDrawer viewOnly={viewOnly} onClose={overlays.closeCreate} /> : null}
      {archiving ? <ArchiveDialog target={archiving} viewOnly={viewOnly} onClose={overlays.closeArchive} /> : null}
    </>
  );
}
