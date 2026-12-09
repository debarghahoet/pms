import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { TARGETS } from '../copy.ts';
import type { TargetsAction } from './listModel.ts';

const LABELS: Record<TargetsAction, string> = {
  addEntry: TARGETS.addEntry,
  setTarget: TARGETS.setTarget,
  openTeam: TARGETS.mine.empty.teamAction,
};

/** The page's one primary action, wherever it stands (the header or the empty state): the tour's `targets.primary`. Writes are disabled with the reason while view-only; opening the team view is not a write. */
export function PrimaryAction({ action, viewOnly, onPress }: { action: TargetsAction; viewOnly: boolean; onPress: () => void }): ReactNode {
  return (
    <Button variant="primary" data-tour="targets.primary" onPress={onPress} {...(action === 'openTeam' ? {} : viewOnlyProps(viewOnly))}>
      {LABELS[action]}
    </Button>
  );
}
