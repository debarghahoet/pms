// What the list screen works out from the targets it was given: which are shown under a filter, the headline figures, the
// header's one action and what an empty list says. Pure, so it is tested alone.
import type { WsTarget, WsTargetScope } from '@pms/contracts/api';
import { TARGETS } from '../copy.ts';
import type { TargetsAccess, TargetsPaceFilter } from '../model.ts';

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

/** The page's one primary action, as the page's header or its empty state offers it. */
export type TargetsAction = 'addEntry' | 'setTarget' | 'openTeam';

export interface ListState {
  readonly team: boolean;
  readonly scope: WsTargetScope;
  /** Whether the read brought any targets at all, before the status filter. */
  readonly hasTargets: boolean;
}

/**
 * The header's action: add an entry on my current targets (when one can take an entry), set a target on the team's. With
 * nothing to act on it moves into the empty state (`emptyAction`), so the page never has two.
 */
export function headerAction(state: ListState & { readonly enterable: number }): Extract<TargetsAction, 'addEntry' | 'setTarget'> | null {
  if (state.team) return state.hasTargets || state.scope !== 'current' ? 'setTarget' : null;
  return state.scope === 'current' && state.enterable > 0 ? 'addEntry' : null;
}

/** The empty state's action: set a target on the team view, or point a manager from their own empty list to the team's. */
export function emptyAction(state: Pick<ListState, 'team' | 'scope'> & { readonly manager: boolean }): Extract<TargetsAction, 'setTarget' | 'openTeam'> | null {
  if (state.scope !== 'current') return null;
  if (state.team) return 'setTarget';
  return state.manager ? 'openTeam' : null;
}

/** What an empty list says, for the view and scope it is in. */
export function emptyCopy({ team, scope, admin, manager }: Pick<ListState, 'team' | 'scope'> & TargetsAccess): { readonly title: string; readonly body: string } {
  const empty = team ? TARGETS.team.empty : TARGETS.mine.empty;
  if (scope === 'past' || scope === 'archived') return empty[scope];
  if (team) return { title: TARGETS.team.empty.title, body: admin ? TARGETS.team.empty.admin : TARGETS.team.empty.body };
  return { title: TARGETS.mine.empty.title, body: manager ? TARGETS.mine.empty.bodyForManager : TARGETS.mine.empty.body };
}

/** A period as a key: the name and the two days, so two targets share a period only when all three are the same. */
const periodKey = (target: Pick<WsTarget, 'periodLabel' | 'periodFrom' | 'periodTo'>): string => `${target.periodLabel}|${target.periodFrom}|${target.periodTo}`;

/**
 * The period most of the targets share (the first, on a tie), which the toolbar states once; null for none. A card says its
 * own period only when it differs from this one.
 */
export function commonPeriod(targets: readonly Pick<WsTarget, 'periodLabel' | 'periodFrom' | 'periodTo'>[]): { readonly key: string; readonly label: string } | null {
  const counts = new Map<string, { label: string; count: number }>();
  for (const target of targets) {
    const key = periodKey(target);
    counts.set(key, { label: target.periodLabel, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  let best: { key: string; label: string; count: number } | null = null;
  for (const [key, entry] of counts) if (best === null || entry.count > best.count) best = { key, ...entry };
  return best === null ? null : { key: best.key, label: best.label };
}

/** Whether a card has to say its period: it is not the one the toolbar states. */
export const differsFrom = (target: Pick<WsTarget, 'periodLabel' | 'periodFrom' | 'periodTo'>, common: { readonly key: string } | null): boolean => common === null || periodKey(target) !== common.key;
