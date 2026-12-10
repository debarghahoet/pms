import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { TARGETS } from '../copy.ts';
import type { TargetsAction } from './listModel.ts';

const LABELS: Record<TargetsAction, string> = {
  addEntry: TARGETS.addEntry,
  setTarget: TARGETS.setTarget,
};

/** The page's one primary action, in the header: the tour's `targets.primary`. Writes are disabled with the reason while view-only. */
export function PrimaryAction({ action, viewOnly, onPress }: { action: TargetsAction; viewOnly: boolean; onPress: () => void }): ReactNode {
  return (
    <Button variant="primary" data-tour="targets.primary" onPress={onPress} {...viewOnlyProps(viewOnly)}>
      {LABELS[action]}
    </Button>
  );
}
