// What the list screen works out from the targets it was given: which are shown under a filter, the headline figures, the
// header's one action and what an empty list says. Pure, so it is tested alone.
import type { WsTarget, WsTargetScope } from '@pms/contracts/api';
import type { PeriodState } from '../../../shared/period.ts';
import { TARGETS } from '../copy.ts';
import type { TargetsPaceFilter } from '../model.ts';

/** Whether a target is shown under a filter. */
export function matchesPace(target: Pick<WsTarget, 'pace' | 'entryDue'>, filter: TargetsPaceFilter | undefined): boolean {
  if (filter === undefined) return true;
  if (filter === 'due') return target.entryDue;
  return filter === 'behind' ? target.pace === 'behind' : target.pace === 'ahead' || target.pace === 'on_pace';
}

export interface Headline {
  readonly total: number;
  readonly onTrack: number;
  readonly behind: number;
  readonly due: number;
  /** The mean achievement, each target counted up to 100, and the mean share of its period gone. */
  readonly averageAchievement: number;
  readonly averageElapsed: number;
}

/** The four figures above a list, over the targets as loaded. */
export function headline(targets: readonly WsTarget[]): Headline {
  const total = targets.length;
  const mean = (pick: (target: WsTarget) => number): number => (total === 0 ? 0 : Math.round(targets.reduce((sum, target) => sum + pick(target), 0) / total));
  return {
    total,
    onTrack: targets.filter((target) => matchesPace(target, 'on_track')).length,
    behind: targets.filter((target) => target.pace === 'behind').length,
    due: targets.filter((target) => target.entryDue).length,
    averageAchievement: mean((target) => Math.min(100, target.achievementPercent)),
    averageElapsed: mean((target) => target.elapsedPercent),
  };
}

/** The page's one primary action, as its header offers it. */
export type TargetsAction = 'addEntry' | 'setTarget';

export interface ListState {
  readonly team: boolean;
  readonly scope: WsTargetScope;
  /** Where the quarter chosen stands against today, and its name: a closed quarter says what was, not what is yet to come. */
  readonly state: PeriodState;
  readonly quarter: string;
  /** Whether the read brought any targets at all, before the status filter. */
  readonly hasTargets: boolean;
}

/**
 * The header's action: add an entry on my current targets (when one can take an entry), set a target on the team's. The team's
 * keeps it in every state (empty, loading, failed), so the empty card never repeats it (`emptyAction` has none there).
 */
export function headerAction(state: Pick<ListState, 'team' | 'scope'> & { readonly enterable: number }): Extract<TargetsAction, 'addEntry' | 'setTarget'> | null {
  if (state.team) return 'setTarget';
  return state.scope === 'current' && state.enterable > 0 ? 'addEntry' : null;
}

/** The empty card's quiet button: none on the team view (the header has "Set target"); a manager's own empty list points to the team's. */
export function emptyAction(state: Pick<ListState, 'team' | 'scope'> & { readonly manager: boolean }): 'openTeam' | null {
  if (state.scope !== 'current' || state.team) return null;
  return state.manager ? 'openTeam' : null;
}

/** What an empty list says, for the view and scope it is in: one sentence. */
export function emptyCopy({ team, scope, state, quarter }: Pick<ListState, 'team' | 'scope' | 'state' | 'quarter'>): string {
  const empty = team ? TARGETS.team.empty : TARGETS.mine.empty;
  if (scope === 'past') return empty.past;
  return scope === 'archived' ? empty.archived(state, quarter) : empty.current(state, quarter);
}
