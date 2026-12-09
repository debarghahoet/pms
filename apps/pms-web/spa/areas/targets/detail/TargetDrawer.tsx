// A target's drawer: its details over the list, opened by `?target=` (and `&do=entry` or `&do=edit` for its forms), so the
// URL opens it, Back closes it, and the list under it is not read again. One overlay does it all: the entry form and the edit
// form take the drawer's body in place, so nothing is ever opened over it but the archive confirmation.
import { type ReactNode, useState } from 'react';
import { TargetPanel, type TargetPanelProps } from './TargetPanel.tsx';

export type TargetDrawerProps = Omit<TargetPanelProps, 'shownId'>;

/**
 * The drawer, started afresh for each opening: what was typed in its forms (and a refusal of them) belongs to that opening
 * of that target, so Escape, the scrim or Back followed by another target's Edit never shows, or saves, the first one's
 * draft. While it slides away it keeps what it showed, so it does not empty first.
 */
export function TargetDrawer(props: TargetDrawerProps): ReactNode {
  const { id } = props;
  // the id last shown, whether it is open, and how many times it has opened: React's way to adjust state while rendering
  const [opening, setOpening] = useState<{ readonly id: string | undefined; readonly open: boolean; readonly count: number }>({ id, open: id !== undefined, count: 0 });
  if (id !== undefined && (!opening.open || id !== opening.id)) setOpening({ id, open: true, count: opening.count + 1 });
  else if (id === undefined && opening.open) setOpening({ id: opening.id, open: false, count: opening.count });
  return <TargetPanel key={opening.count} {...props} shownId={id ?? opening.id} />;
}
