// The goals module's arithmetic, with no I/O: the calendar quarter a period key names, a key result's progress, and an
// objective's. Everything here is a pure function, so the rules are tested without a database.
//
// - A key result's progress is where its current value sits between its start and its target, clamped to 0 to 100; a
//   yes/no milestone is 0 or 100. A target equal to the start is 100 once the current value reaches it, else 0.
// - An objective's progress is the weighted mean of its active key results' progress (weights in thousandths), clamped
//   to 0 to 100. With no key results it is the mean of its aligned children's progress (the children that are active
//   or closed: a draft is nobody's figure yet, a cancelled one is gone). With neither it is 0.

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

/**
 * Every given objective's progress, 0 to 100 (not rounded), from the objectives of one quarter and the active key
 * results of those objectives. A parent loop in the data ends instead of looping.
 */
export function computeProgress(objectives: readonly ProgressObjective[], keyResults: readonly ProgressKeyResult[]): Map<string, number> {
  const own = new Map<string, { sum: number; weight: number }>();
  for (const kr of keyResults) {
    const total = own.get(kr.objectiveId) ?? { sum: 0, weight: 0 };
    total.sum += keyResultProgress(kr) * kr.weight;
    total.weight += kr.weight;
    own.set(kr.objectiveId, total);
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
    if (mine !== undefined && mine.weight > 0) {
      value = clamp(mine.sum / mine.weight);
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
