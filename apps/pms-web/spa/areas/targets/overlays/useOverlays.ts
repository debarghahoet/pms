import type { WsTarget } from '@pms/contracts/api';
import { useState } from 'react';

/** An entry to add: to one of these targets, starting on the one named (the header's lists them all, a card's or a row's has its own). */
export interface EntryRequest {
  readonly targets: readonly WsTarget[];
  readonly initialId?: string | undefined;
}

/** Which dialogs and drawers the page has open besides the target's own (which the URL opens), and how to open and close them. */
export interface Overlays {
  readonly entering: EntryRequest | null;
  readonly creating: boolean;
  readonly archiving: WsTarget | null;
  readonly openEntry: (request: EntryRequest) => void;
  readonly openCreate: () => void;
  readonly openArchive: (target: WsTarget) => void;
  readonly closeEntry: () => void;
  readonly closeCreate: () => void;
  readonly closeArchive: () => void;
}

export function useOverlays(): Overlays {
  const [entering, setEntering] = useState<EntryRequest | null>(null);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<WsTarget | null>(null);
  return {
    entering,
    creating,
    archiving,
    openEntry: setEntering,
    openCreate: () => setCreating(true),
    openArchive: setArchiving,
    closeEntry: () => setEntering(null),
    closeCreate: () => setCreating(false),
    closeArchive: () => setArchiving(null),
  };
}
