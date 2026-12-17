// The goals and targets of a read, as the dashboards' arithmetic takes them (home/measure.ts): rows from home/read.ts's statements in, plain facts out. Shared by
// Home and My team, which read the same rows by the same rules, so a figure of a person is one figure on both.
import type { WsRow } from '../core/index.ts';
import type { ProgressFacts } from '../okr/data.ts';
import type { GoalFacts, TargetFacts } from './measure.ts';

const text = (v: unknown): string => String(v);
const nullableText = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v ?? 0);

export interface GoalRecord extends GoalFacts {
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly ownerId: string;
}

/** The goal rows (one a key result) as goals with their key results, in the order they came. */
export function goalsFrom(rows: readonly WsRow[]): GoalRecord[] {
  const byId = new Map<string, { goal: Omit<GoalRecord, 'keyResults'>; keyResults: GoalFacts['keyResults'][number][] }>();
  for (const r of rows) {
    const id = text(r.id);
    let entry = byId.get(id);
    if (entry === undefined) {
      entry = {
        goal: {
          id,
          title: nullableText(r.title) ?? '',
          status: r.status as GoalFacts['status'],
          closed: r.state === 'closed',
          weight: num(r.weight),
          createdAt: text(r.created_at),
          periodFrom: nullableText(r.period_from) ?? '',
          periodTo: nullableText(r.period_to) ?? '',
          ownerId: nullableText(r.owner_person_id) ?? '',
        },
        keyResults: [],
      };
      byId.set(id, entry);
    }
    if (r.kr_id !== null && r.kr_id !== undefined) {
      entry.keyResults.push({
        id: text(r.kr_id),
        metric: text(r.metric),
        start: num(r.start_value),
        target: num(r.target_value),
        current: num(r.current_value),
        weight: num(r.kr_weight),
        createdAt: text(r.kr_created_at),
      });
    }
  }
  return [...byId.values()].map((e) => ({ ...e.goal, keyResults: e.keyResults }));
}

export const targetOf = (r: WsRow): TargetFacts => ({
  id: text(r.id),
  metricName: text(r.metric_name),
  periodLabel: text(r.period_label),
  periodFrom: text(r.period_from),
  periodTo: text(r.period_to),
  targetValue: num(r.target_value),
  direction: r.direction as TargetFacts['direction'],
  aggregation: r.aggregation as TargetFacts['aggregation'],
});

/** The goals with the active targets attached to them (from `progressFacts`), which their progress at a past date is read from as well as their key results. */
export function withTargets<T extends GoalFacts>(goals: readonly T[], facts: ProgressFacts): T[] {
  return goals.map((goal) => ({ ...goal, targets: facts.targets.get(goal.id) ?? [] }));
}
