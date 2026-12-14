// Every overlay of the targets page: the target's drawer, the entry dialog, the create drawer and the archive confirmation.
// The page loads this file's chunk on its own (./OverlayBoundary.tsx), so none of it is in the first screen.
import type { WsTarget } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { TargetDrawer } from '../detail/TargetDrawer.tsx';
import { ArchiveDialog } from '../forms/ArchiveDialog.tsx';
import { CreateTargetDrawer } from '../forms/CreateTargetDrawer.tsx';
import { EntryDialog } from '../forms/EntryDialog.tsx';
import { useOverlayTarget } from '../../../shared/useOverlayTarget.ts';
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
  // each stays mounted as it closes, so it fades out; the request it showed is held while it does, and each opening starts clean
  const entry = useOverlayTarget(overlays.entering);
  const create = useOverlayTarget(overlays.creating ? true : null);
  const archive = useOverlayTarget(overlays.archiving);
  return (
    <>
      <TargetDrawer id={targetId} mode={mode} summary={summary} viewOnly={viewOnly} onOpenChange={onDrawerOpenChange} onMode={onMode} onArchive={overlays.openArchive} />
      {entry.shown === undefined ? null : <EntryDialog key={entry.key} targets={entry.shown.targets} initialId={entry.shown.initialId} viewOnly={viewOnly} isOpen={entry.open} onClose={overlays.closeEntry} />}
      {create.shown === undefined ? null : <CreateTargetDrawer key={create.key} viewOnly={viewOnly} isOpen={create.open} onClose={overlays.closeCreate} />}
      {archive.shown === undefined ? null : <ArchiveDialog key={archive.key} target={archive.shown} viewOnly={viewOnly} isOpen={archive.open} onClose={overlays.closeArchive} />}
    </>
  );
}
