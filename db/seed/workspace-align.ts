// Which goal a person's goal is aligned to: the ids of the company's and the departments' goals of this quarter (workspace-showcase.ts writes
// them first), and the rule that picks a department goal for a person's goal. Ids only, so the files that write the people's goals can name a
// parent without importing the file that writes it. Synthetic and deterministic like every id of the seed.
import { seedId } from './ids.ts';
import type { Org } from './org.ts';
import type { DeptKey } from './roster.ts';

/** How many goals each department has this quarter (workspace-showcase.ts's DEPARTMENT_GOALS; its test checks they agree). */
export const DEPARTMENT_GOAL_COUNT: Readonly<Record<DeptKey, number>> = { tech: 2, product: 2, marketing: 2, people: 2, leadership: 1 };

export const companyGoalId = (n: number): string => seedId('ws_objective', 'showcase', `now.company.${n}`);
export const departmentGoalId = (dept: DeptKey, n: number): string => seedId('ws_objective', 'showcase', `now.dept.${dept}.${n}`);

const hash = (text: string): number => Number.parseInt(seedId('align', text).slice(0, 8), 16);

/**
 * The department goal a person's current goal `n` is aligned to, or null: about one goal in four stands alone, so the share of goals tied to a
 * company goal is believable and not everything. A goal of the last quarter is never aligned (its parents are this quarter's).
 */
export function parentOf(org: Org, personKey: string, n: number): string | null {
  const dept = org.get(personKey).spec.dept;
  const count = DEPARTMENT_GOAL_COUNT[dept];
  const h = hash(`${personKey}|${n}`);
  if (count === 0 || h % 4 === 0) return null;
  return departmentGoalId(dept, (n + Math.floor(h / 4)) % count);
}
