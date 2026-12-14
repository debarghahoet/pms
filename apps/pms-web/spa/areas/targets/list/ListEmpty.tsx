import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { PageEmpty } from '../../../shared/layout.tsx';
import { TARGETS } from '../copy.ts';
import type { TargetsAccess } from '../model.ts';
import { emptyAction, emptyCopy, type ListState } from './listModel.ts';

export interface ListEmptyProps extends ListState {
  access: TargetsAccess;
  /** The empty card's one quiet button: open the team view. */
  onOpenTeam: () => void;
  onClearFilters: () => void;
}

/**
 * A list with nothing to show: one plain sentence. Targets that the status filter hides get one quiet way back, to clear it; with
 * no targets at all there is no button where the page header already offers one ("Set target" on the team view), and a manager's
 * own empty list points to the team's.
 */
export function ListEmpty({ team, scope, hasTargets, access, onOpenTeam, onClearFilters }: ListEmptyProps): ReactNode {
  // the team's table draws its own ghost in its columns under this line; My targets' cards stand on their own
  const ghost = team ? false : ({ kind: 'rows' } as const);
  if (hasTargets) {
    return (
      <PageEmpty
        title={TARGETS.noMatch.message}
        level={2}
        placeholder={ghost}
        action={
          <Button variant="quiet" size="sm" onPress={onClearFilters}>
            {TARGETS.noMatch.action}
          </Button>
        }
      />
    );
  }
  const action = emptyAction({ team, scope, manager: access.manager });
  return (
    <PageEmpty
      title={emptyCopy({ team, scope })}
      level={2}
      placeholder={ghost}
      action={
        action === null ? null : (
          <Button variant="quiet" size="sm" onPress={onOpenTeam}>
            {TARGETS.mine.empty.teamAction}
          </Button>
        )
      }
    />
  );
}
