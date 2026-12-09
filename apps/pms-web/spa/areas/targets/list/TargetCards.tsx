import type { WsTarget } from '@pms/contracts/api';
import type { CSSProperties, ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { targetsHref, type TargetsSearch } from '../model.ts';
import { differsFrom, type commonPeriod } from './listModel.ts';
import { TargetCard } from './TargetCard.tsx';

export interface TargetCardsProps {
  targets: readonly WsTarget[];
  search: TargetsSearch;
  viewOnly: boolean;
  onAddEntry: (target: WsTarget) => void;
  /** The period the toolbar states; a card whose period differs says its own. */
  common: ReturnType<typeof commonPeriod>;
}

/** My targets: a list of cards, two across where there is room. Each card is one link to the target's drawer. */
export function TargetCards({ targets, search, viewOnly, onAddEntry, common }: TargetCardsProps): ReactNode {
  return (
    <CardGrid columns={2} as="list">
      {targets.map((target, index) => (
        // the stagger is the one inline style the motion utilities ask for (docs/dev/workspace-ui.md, "Motion"): the kit's Card takes no style
        <li key={target.id} className="motion-rise" style={{ '--index': index } as CSSProperties}>
          <TargetCard target={target} href={targetsHref(search, { target: target.id, do: undefined })} onAddEntry={() => onAddEntry(target)} showPeriod={differsFrom(target, common)} viewOnly={viewOnly} />
        </li>
      ))}
    </CardGrid>
  );
}
