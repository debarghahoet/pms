// The goals module's arithmetic, with no I/O: the calendar quarter a period key names, a key result's progress, and an
// objective's. Everything here is a pure function, so the rules are tested without a database.
//
// - A key result's progress is where its current value sits between its start and its target, clamped to 0 to 100; a
//   yes/no milestone is 0 or 100. A target equal to the start is 100 once the current value reaches it, else 0.
// - A target's contribution to a goal is its achievement stopped at 100 (the achievement the Targets page shows, which
//   itself runs to 999), at a weight of 1000 (a weight of 1, as a key result has by default).
// - An objective's progress is the weighted mean of its active key results' progress and its attached active targets'
//   contribution (weights in thousandths), clamped to 0 to 100. With neither it is the mean of its aligned children's
//   progress (the children that are active or closed: a draft is nobody's figure yet, a cancelled one is gone). With no
//   children either it is 0. So a goal that has a target of its own, or a key result, is measured by those and no longer
//   by the goals aligned to it.

export type PeriodKey = `${number}-Q${1 | 2 | 3 | 4}`;

/** Quarter `q` (1 to 4) of `year`: its key and its first and last day. */
export function quarter(year: number, q: number): { key: PeriodKey; from: string; to: string } {
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = [31, 30, 30, 31][q - 1] ?? 31; // Mar, Jun, Sep, Dec: 31, 30, 30, 31
  const pad = (n: number): string => String(n).padStart(2, '0');
  // four digits always: `0999-Q1` must give `0999-01-01`, a date SQLite (and the period's CHECK) reads, and the same key back
  const yyyy = String(year).padStart(4, '0');
  return {
    key: `${yyyy}-Q${q as 1 | 2 | 3 | 4}` as PeriodKey,
    from: `${yyyy}-${pad(startMonth)}-01`,
    to: `${yyyy}-${pad(endMonth)}-${pad(lastDay)}`,
  };
}

/** The quarter a business date (`YYYY-MM-DD`) falls in. */
export function periodOf(date: string): { key: PeriodKey; from: string; to: string } {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return quarter(year, Math.floor((month - 1) / 3) + 1);
}

/** A key such as `2026-Q4` as its parts, or null for anything else. */
export function parsePeriod(key: string): { key: PeriodKey; from: string; to: string } | null {
  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  return match === null ? null : quarter(Number(match[1]), Number(match[2]));
}

/** The quarter `by` quarters after `key` (before, when negative). */
export function shiftPeriod(key: string, by: number): { key: PeriodKey; from: string; to: string } | null {
  const parts = parsePeriod(key);
  if (parts === null) return null;
  const index = Number(key.slice(0, 4)) * 4 + (Number(key.slice(6)) - 1) + by;
  return quarter(Math.floor(index / 4), (index % 4) + 1);
}

/** The keys of the quarters a period (`from` to `to`, business dates) touches, oldest first: at most `limit` of them. */
export function quartersBetween(from: string, to: string, limit = 8): PeriodKey[] {
  const keys: PeriodKey[] = [];
  let at: { key: PeriodKey } | null = periodOf(from);
  const last = periodOf(to).key;
  while (at !== null && at.key <= last && keys.length < limit) {
    keys.push(at.key);
    at = shiftPeriod(at.key, 1);
  }
  return keys;
}

const clamp = (n: number): number => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

export interface KeyResultFigures {
  readonly metric: string;
  readonly start: number;
  readonly target: number;
  readonly current: number;
}

/** A key result's progress, 0 to 100 (not rounded). */
export function keyResultProgress(kr: KeyResultFigures): number {
  if (kr.metric === 'boolean') return kr.current >= 1000 ? 100 : 0;
  if (kr.target === kr.start) return kr.current >= kr.target ? 100 : 0;
  return clamp(((kr.current - kr.start) / (kr.target - kr.start)) * 100);
}

/** What a target adds to the goal it counts toward: its weight, in thousandths (a weight of 1). */
export const TARGET_WEIGHT = 1000;

/** One thing a goal is measured by: a progress figure, 0 to 100, and a weight in thousandths. */
export interface ProgressPart {
  readonly progress: number;
  readonly weight: number;
}

/** A target's part of a goal: its achievement (up to 999) stopped at 100, at `TARGET_WEIGHT`. */
export const targetPart = (achievement: number): ProgressPart => ({ progress: clamp(achievement), weight: TARGET_WEIGHT });

/** A key result's part of a goal: its progress at its weight. */
export const keyResultPart = (kr: KeyResultFigures & { readonly weight: number }): ProgressPart => ({ progress: keyResultProgress(kr), weight: kr.weight });

/**
 * A goal's own progress from the parts it is measured by (its key results and its targets), 0 to 100 (not rounded): their weighted
 * mean. Null when it has none, which is where a goal falls back on the goals aligned to it. The one formula every figure of a goal
 * is made by, now (`computeProgress`) or as of a past date (the weekly series, Home's trend).
 */
export function ownProgress(parts: readonly ProgressPart[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const part of parts) {
    sum += part.progress * part.weight;
    weight += part.weight;
  }
  return weight > 0 ? clamp(sum / weight) : null;
}

export interface ProgressObjective {
  readonly id: string;
  readonly parentId: string | null;
  readonly state: string;
}

export interface ProgressKeyResult extends KeyResultFigures {
  readonly objectiveId: string;
  /** Thousandths: 1000 is a weight of 1. */
  readonly weight: number;
}

/** A target attached to a goal, as the goal's progress takes it: its state and its achievement (0 to 999, as the Targets page shows it). */
export interface ProgressTarget {
  readonly objectiveId: string;
  readonly state: string;
  readonly achievement: number;
}

/**
 * Every given objective's progress, 0 to 100 (not rounded), from the objectives of one quarter, the active key results of those
 * objectives and the targets attached to them (only an active target counts). A parent loop in the data ends instead of looping.
 */
export function computeProgress(
  objectives: readonly ProgressObjective[],
  keyResults: readonly ProgressKeyResult[],
  targets: readonly ProgressTarget[] = [],
): Map<string, number> {
  const parts = new Map<string, ProgressPart[]>();
  const add = (objectiveId: string, part: ProgressPart): void => {
    const list = parts.get(objectiveId);
    if (list === undefined) parts.set(objectiveId, [part]);
    else list.push(part);
  };
  for (const kr of keyResults) add(kr.objectiveId, keyResultPart(kr));
  for (const target of targets) if (target.state === 'active') add(target.objectiveId, targetPart(target.achievement));
  const own = new Map<string, number>();
  for (const [id, list] of parts) {
    const value = ownProgress(list);
    if (value !== null) own.set(id, value);
  }
  const children = new Map<string, string[]>();
  for (const o of objectives) {
    if (o.parentId === null || (o.state !== 'active' && o.state !== 'closed')) continue;
    const list = children.get(o.parentId) ?? [];
    list.push(o.id);
    children.set(o.parentId, list);
  }
  const memo = new Map<string, number>();
  const walking = new Set<string>();
  const progressOf = (id: string): number => {
    const done = memo.get(id);
    if (done !== undefined) return done;
    const mine = own.get(id);
    let value = 0;
    if (mine !== undefined) {
      value = mine;
    } else if (!walking.has(id)) {
      walking.add(id);
      const kids = children.get(id) ?? [];
      value = kids.length === 0 ? 0 : clamp(kids.reduce((sum, kid) => sum + progressOf(kid), 0) / kids.length);
      walking.delete(id);
    }
    memo.set(id, value);
    return value;
  };
  return new Map(objectives.map((o) => [o.id, progressOf(o.id)]));
}

/** A progress figure as a whole percent. */
export const wholePercent = (progress: number): number => Math.round(clamp(progress));
