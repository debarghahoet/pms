import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { TARGETS } from '../copy.ts';
import type { TargetsAccess } from '../model.ts';
import { emptyAction, emptyCopy, type ListState } from './listModel.ts';
import { PrimaryAction } from './PrimaryAction.tsx';

export interface ListEmptyProps extends ListState {
  access: TargetsAccess;
  viewOnly: boolean;
  /** The empty state's own action: set a target, or open the team view. */
  onAction: (action: 'setTarget' | 'openTeam') => void;
  onClearFilters: () => void;
}

/**
 * A list with nothing to show. Targets that the status filter hides get one way back, to clear it; with no targets at all
 * the panel says what belongs here and offers the one action that fills it, when the person has one.
 */
export function ListEmpty({ team, scope, hasTargets, access, viewOnly, onAction, onClearFilters }: ListEmptyProps): ReactNode {
  if (hasTargets) {
    return (
      <PageEmpty title={TARGETS.noMatch.title} level={2} action={<Button onPress={onClearFilters}>{TARGETS.noMatch.action}</Button>}>
        {TARGETS.noMatch.body}
      </PageEmpty>
    );
  }
  const copy = emptyCopy({ team, scope, ...access });
  const action = emptyAction({ team, scope, manager: access.manager });
  return (
    <PageEmpty title={copy.title} level={2} action={action === null ? null : <PrimaryAction action={action} viewOnly={viewOnly} onPress={() => onAction(action)} />}>
      {copy.body}
    </PageEmpty>
  );
}
