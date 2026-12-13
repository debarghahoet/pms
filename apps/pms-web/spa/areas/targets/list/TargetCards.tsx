import type { WsTarget } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { targetsHref, type TargetsSearch } from '../model.ts';
import { TargetCard } from './TargetCard.tsx';

export interface TargetCardsProps {
  targets: readonly WsTarget[];
  search: TargetsSearch;
  viewOnly: boolean;
  onAddEntry: (target: WsTarget) => void;
  /** Whether a target's period is the one the toolbar states: its card then leaves its own out. */
  isPeriod: (target: WsTarget) => boolean;
}

/** My targets: a list of cards, two across where there is room. Each card is one link to the target's drawer. */
export function TargetCards({ targets, search, viewOnly, onAddEntry, isPeriod }: TargetCardsProps): ReactNode {
  return (
    <CardGrid columns={2} as="list">
      {targets.map((target) => (
        <li key={target.id}>
          <TargetCard target={target} href={targetsHref(search, { target: target.id, do: undefined })} onAddEntry={() => onAddEntry(target)} showPeriod={!isPeriod(target)} viewOnly={viewOnly} />
        </li>
      ))}
    </CardGrid>
  );
}
