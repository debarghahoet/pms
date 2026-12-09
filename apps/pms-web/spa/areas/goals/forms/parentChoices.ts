// The goals a goal may be aligned to, and how the picker lists them. Pure, so each rule is checked without drawing a form.
// Any active goal of the quarter is offered, at any level and in any team, except the goal itself and the goals aligned
// its aligned goals (aligning to one of those would make a loop). They come in four groups, first to last: goals owned by the people
// above the caller (their manager, and theirs), goals of the caller's own department, the company's goals, and other teams'.
import type { WsOkrContext, WsOkrLevel, WsOkrObjectiveSummary } from '@pms/contracts/api';
import { GOALS } from '../copy.ts';

export type ParentGroup = 'manager' | 'department' | 'company' | 'other';
export const PARENT_GROUPS: readonly ParentGroup[] = ['manager', 'department', 'company', 'other'];

/** Where the caller sits: what the groups are measured from. */
export type Whereabouts = WsOkrContext['me'];

export interface ParentChoice {
  readonly id: string;
  /** The goal and its owner: what a search matches and what the field shows once chosen. */
  readonly label: string;
  /** Its group, its level and its team, under the label. */
  readonly description: string;
  readonly group: ParentGroup | null;
}

/** The ids of the aligned goals of `id`, at any depth, among `items`. */
export function descendantsOf(items: readonly WsOkrObjectiveSummary[], id: string): Set<string> {
  const under = new Map<string, string[]>();
  for (const item of items) if (item.parentId !== null) under.set(item.parentId, [...(under.get(item.parentId) ?? []), item.id]);
  const found = new Set<string>();
  const queue = [id];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    for (const child of under.get(next) ?? []) {
      if (found.has(child)) continue;
      found.add(child);
      queue.push(child);
    }
  }
  return found;
}

/** The group a goal is listed in: the first of the four it belongs to. */
export function groupOf(goal: Pick<WsOkrObjectiveSummary, 'level' | 'owner' | 'team'>, me: Whereabouts): ParentGroup {
  if (me.managerIds.includes(goal.owner.id)) return 'manager';
  if (goal.level === 'company') return 'company';
  return me.departmentId !== null && goal.team?.id === me.departmentId ? 'department' : 'other';
}

const choice = (goal: { id: string; title: string; level: WsOkrLevel; owner: { displayName: string }; team: { name: string } | null }, group: ParentGroup | null): ParentChoice => ({
  id: goal.id,
  label: GOALS.form.parentChoice(goal.title, goal.owner.displayName),
  description:
    group === null ? GOALS.levels[goal.level] : GOALS.form.parentLine(GOALS.form.parentGroups[group], GOALS.levels[goal.level], goal.level === 'company' ? null : (goal.team?.name ?? null)),
  group,
});

/**
 * Every goal `items` offers to align to, grouped: active ones only, not `selfId` and not its aligned goals. Within a
 * group by title. `keep` is the goal already chosen, which stays listed even when it is no longer active.
 */
export function parentChoices(
  items: readonly WsOkrObjectiveSummary[],
  { selfId, me, keep }: { selfId: string | undefined; me: Whereabouts; keep?: { id: string; title: string; level: WsOkrLevel } | null },
): ParentChoice[] {
  const barred = selfId === undefined ? new Set<string>() : new Set([selfId, ...descendantsOf(items, selfId)]);
  const rank = (group: ParentGroup): number => PARENT_GROUPS.indexOf(group);
  const found = items
    .filter((item) => item.state === 'active' && !barred.has(item.id))
    .map((item) => ({ item, group: groupOf(item, me) }))
    .sort((a, b) => rank(a.group) - rank(b.group) || a.item.title.localeCompare(b.item.title, 'en', { sensitivity: 'base' }) || a.item.id.localeCompare(b.item.id))
    .map(({ item, group }) => choice(item, group));
  if (keep !== undefined && keep !== null && !found.some((option) => option.id === keep.id)) {
    found.unshift({ id: keep.id, label: keep.title, description: GOALS.levels[keep.level], group: null });
  }
  return found;
}
