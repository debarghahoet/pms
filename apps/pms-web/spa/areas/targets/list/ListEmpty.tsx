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

/** What an empty list says: one plain sentence, and at most one quiet button. */
export interface ListEmptyLine {
  message: string;
  action: ReactNode;
}

/**
 * A list with nothing to show: one plain sentence. Targets that the status filter hides get one quiet way back, to clear it; with
 * no targets at all there is no button where the page header already offers one ("Set target" on the team view), and a manager's
 * own empty list points to the team's.
 */
export function listEmptyLine({ team, scope, state, quarter, hasTargets, access, onOpenTeam, onClearFilters }: ListEmptyProps): ListEmptyLine {
  if (hasTargets) {
    return {
      message: TARGETS.noMatch.message,
      action: (
        <Button variant="quiet" size="sm" onPress={onClearFilters}>
          {TARGETS.noMatch.action}
        </Button>
      ),
    };
  }
  const action = emptyAction({ team, scope, manager: access.manager });
  return {
    message: emptyCopy({ team, scope, state, quarter }),
    action:
      action === null ? null : (
        <Button variant="quiet" size="sm" onPress={onOpenTeam}>
          {TARGETS.mine.empty.teamAction}
        </Button>
      ),
  };
}

/** My targets' empty panel (the cards stand on their own, so it holds a list's ghost); the team's table draws its own ghost from `listEmptyLine`. */
export function ListEmpty(props: ListEmptyProps): ReactNode {
  const line = listEmptyLine(props);
  return <PageEmpty title={line.message} level={2} placeholder={{ kind: 'rows' }} action={line.action} />;
}
