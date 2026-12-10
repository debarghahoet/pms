// More performance demo data, so the staging screens of the managers' teams show content instead of empty states: for Tech Manager A and
// the reports of his that workspace-performance.ts gives no goals, this quarter's goals with their key results and weekly history, the
// last quarter's closed goals, and targets with their entries. Synthetic, deterministic and idempotent like every row of the seed: ids come
// from seedId, every date is counted back from the as-of day (nothing is dated after it), and every row has a shape the app itself writes.
// Values are in thousandths, so 40000 is 40. Nothing here is sealed: titles, notes and descriptions are plain columns. Role labels only.
import { type Rng, rng, seedId } from './ids.ts';
import type { Org } from './org.ts';
import { type DayNumber, isoDate, isoWeekday, ist, parseIsoDate } from './time.ts';
import { PLANS, type Quarter, quarterOf } from './workspace-performance.ts';
import type { SeedWriter } from './writer.ts';

type Status = 'on_track' | 'at_risk' | 'off_track';
type Shape = 'steady' | 'fast' | 'late' | 'step' | 'stall' | 'dip';

const TH = 1000;
const STATUS_RANK: Readonly<Record<Status, number>> = { on_track: 1, at_risk: 2, off_track: 3 };
const STATUS_WORD: Readonly<Record<Status, string>> = { on_track: 'on track', at_risk: 'at risk', off_track: 'off track' };

interface KeyResultPlan {
  readonly title: string;
  readonly metric: 'number' | 'percent' | 'boolean';
  readonly start: number;
  readonly target: number;
  /** Where it stands now (a boolean: 1 when ticked). */
  readonly now: number;
  readonly shape?: Shape;
  /** Its own status now; the goal's status is the worst of its key results'. */
  readonly status?: Status;
  readonly unit?: string;
  /** A rate may wobble; a count never goes backwards (the default). */
  readonly wobbles?: true;
  readonly note?: string;
  /** No update for this many days (the default is six, the last Friday before it): it shows as "not updated" once it is old enough. */
  readonly quiet?: number;
  /** A boolean ticked this many days before the anchor day (the as-of day; for a closed goal, the quarter's last day). */
  readonly doneAgo?: number;
  /** Due this many days from the as-of day (negative: already past). */
  readonly due?: number;
}

interface GoalPlan {
  readonly person: string;
  readonly title: string;
  readonly weight: number;
  readonly keyResults: readonly KeyResultPlan[];
  readonly description?: string;
}

interface TargetPlan {
  readonly person: string;
  readonly metric: string;
  readonly unit: 'number' | 'percent';
  readonly direction: 'higher' | 'lower';
  readonly aggregation: 'sum' | 'latest';
  readonly cadence: 'weekly' | 'monthly';
  readonly target: number;
  /** A sum: the share of the target the entries add up to on 10 Dec, when 77% of the quarter had gone (ahead: 87% and more, on pace: 67 to 86%,
   * behind: 66% or less), scaled to the as-of day. A level (latest): the latest entry as a share of the target. */
  readonly share: number;
  /** The last entry was this many days before the day before the as-of day. */
  readonly quiet?: number;
}

const kr = (title: string, metric: KeyResultPlan['metric'], start: number, target: number, now: number, shape: Shape = 'steady', more: Partial<KeyResultPlan> = {}): KeyResultPlan => ({
  title,
  metric,
  start,
  target,
  now,
  shape,
  ...more,
});

/** This quarter's goals. Each person's weights add to 100. */
const GOALS: readonly GoalPlan[] = [
  { person: 'tech.engineer.04', title: 'Increase unit test coverage', weight: 40, keyResults: [kr('Line coverage', 'percent', 58, 80, 71), kr('Modules above 70%', 'number', 6, 18, 14, 'late', { unit: 'modules' })] },
  {
    person: 'tech.engineer.04',
    title: 'Upgrade the web framework',
    weight: 40,
    keyResults: [
      kr('Services upgraded', 'number', 0, 9, 3, 'stall', { status: 'at_risk', unit: 'services', note: 'Two services need a library replaced first.' }),
      kr('Upgrade guide published', 'boolean', 0, 1, 0, 'steady', { due: 8 }),
    ],
  },
  { person: 'tech.engineer.04', title: 'Cut cloud spend', weight: 20, keyResults: [kr('Monthly spend', 'number', 100, 80, 87, 'fast', { unit: 'lakh', wobbles: true })] },
  {
    person: 'tech.engineer.05',
    title: 'Ship role-based access controls',
    weight: 65,
    keyResults: [kr('Roles released', 'number', 0, 6, 5, 'step', { unit: 'roles' }), kr('Screens covered', 'percent', 0, 100, 81, 'fast')],
  },
  {
    person: 'tech.engineer.05',
    title: 'Reduce incident response time',
    weight: 35,
    keyResults: [kr('Median time to respond', 'number', 45, 15, 22, 'fast', { unit: 'min', wobbles: true }), kr('Alerts with a runbook', 'percent', 30, 90, 66)],
  },
  {
    person: 'tech.engineer.06',
    title: 'Automate release notes',
    weight: 50,
    keyResults: [kr('Services generating notes', 'number', 0, 10, 7, 'late', { unit: 'services' }), kr('Manual hours per release', 'number', 6, 1, 2, 'fast', { unit: 'hrs', wobbles: true })],
  },
  {
    person: 'tech.engineer.06',
    title: 'Reduce bug backlog',
    weight: 50,
    keyResults: [
      kr('Open bugs older than 30 days', 'number', 140, 50, 108, 'stall', { status: 'at_risk', unit: 'bugs', wobbles: true, note: 'New bugs are arriving as fast as they close.' }),
      kr('Bugs triaged within two days', 'percent', 55, 90, 70),
    ],
  },
  {
    person: 'tech.sysadmin',
    title: 'Rotate service credentials',
    weight: 55,
    keyResults: [kr('Credentials rotated', 'percent', 0, 100, 76), kr('Services with automated rotation', 'number', 2, 12, 9, 'late', { unit: 'services' })],
  },
  {
    person: 'tech.sysadmin',
    title: 'Complete quarterly access reviews',
    weight: 45,
    keyResults: [kr('Systems reviewed', 'number', 0, 14, 12, 'steady', { unit: 'systems' }), kr('Stale accounts removed', 'number', 0, 40, 33, 'fast', { unit: 'accounts' })],
  },
  {
    person: 'tech.manager.a',
    title: 'Hire two senior engineers',
    weight: 60,
    description: 'Two senior hires in seat before the new year freeze.',
    keyResults: [kr('Offers accepted', 'number', 0, 2, 1, 'step', { status: 'at_risk', unit: 'offers', note: 'The second candidate is still deciding.' }), kr('Interviews completed', 'number', 0, 24, 17, 'steady', { unit: 'interviews' })],
  },
  {
    person: 'tech.manager.a',
    title: 'Cut code review wait time',
    weight: 40,
    keyResults: [kr('Median review wait', 'number', 30, 12, 17, 'fast', { unit: 'hrs', wobbles: true }), kr('Pull requests open over five days', 'number', 18, 3, 7, 'late', { unit: 'PRs', wobbles: true })],
  },
];

/** Tech Manager A's goals of the last quarter, closed. */
const LAST_GOALS: readonly GoalPlan[] = [
  {
    person: 'tech.manager.a',
    title: 'Build the quarterly roadmap with product',
    weight: 60,
    keyResults: [kr('Roadmap items agreed', 'number', 0, 15, 11, 'fast', { unit: 'items' }), kr('Items delivered on the date', 'percent', 0, 80, 56)],
  },
  { person: 'tech.manager.a', title: 'Hold monthly career talks', weight: 40, keyResults: [kr('Career talks held', 'number', 0, 21, 15, 'steady', { unit: 'talks' })] },
];

const TARGETS: readonly TargetPlan[] = [
  { person: 'tech.manager.a', metric: '1:1s held with reports', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 30, share: 0.8 },
  { person: 'tech.engineer.03', metric: 'Story points delivered', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 300, share: 0.57 },
  { person: 'tech.engineer.03', metric: 'Open production defects', unit: 'number', direction: 'lower', aggregation: 'latest', cadence: 'weekly', target: 10, share: 0.9 },
  { person: 'tech.engineer.04', metric: 'Code coverage', unit: 'percent', direction: 'higher', aggregation: 'latest', cadence: 'monthly', target: 80, share: 0.95 },
  { person: 'tech.engineer.04', metric: 'Pull requests reviewed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 60, share: 0.82 },
  { person: 'tech.engineer.05', metric: 'Story points delivered', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 300, share: 0.85 },
  { person: 'tech.engineer.06', metric: 'Bugs closed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 80, share: 0.55, quiet: 7 },
  { person: 'tech.sysadmin', metric: 'Access requests closed', unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: 150, share: 0.92 },
  { person: 'tech.sysadmin', metric: 'Patch compliance', unit: 'percent', direction: 'higher', aggregation: 'latest', cadence: 'monthly', target: 95, share: 0.98 },
];
/** The last quarter's target, closed with its entries: [person, metric, target, the share reached]. */
const LAST_TARGETS: readonly [string, string, number, number][] = [['tech.manager.a', '1:1s held with reports', 26, 25 / 26]];

/** The quarter's share gone on 10 Dec 2026 (71 of 92 days): the day the `share` figures were set for. */
const REFERENCE_ELAPSED = 71 / 92;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const roundTo = (n: number, digits: number): number => Math.round(n * 10 ** digits) / 10 ** digits;

/** The share (0 to 1) of the way from the first reading to the latest one at time t in (0, 1]. */
function shapeFraction(shape: Shape, t: number, r: Rng): number {
  let s: number;
  switch (shape) {
    case 'steady':
      s = t;
      break;
    case 'fast':
      s = 1 - (1 - t) ** 2.2;
      break;
    case 'late':
      s = t ** 2.4;
      break;
    case 'step':
      s = Math.max(0, (t < 1 ? Math.min(1, (Math.trunc(t * 4.999) + 1) / 5) : 1) - 0.1);
      break;
    case 'stall': // climbs, plateaus for weeks, creeps up again
      s = t <= 0.4 ? 0.6 * Math.min(1, t / 0.4) : t <= 0.75 ? 0.6 + (0.08 * (t - 0.4)) / 0.35 : 0.68 + (0.32 * (t - 0.75)) / 0.25;
      break;
    case 'dip': // climbs, falls back around the middle, recovers
      s = t + (t >= 0.45 && t <= 0.65 ? -0.13 : 0);
      break;
  }
  return clamp(s + (r.next() * 0.05 - 0.025), 0, 1);
}

interface Reading {
  readonly day: DayNumber;
  readonly value: number;
  readonly status: Status;
}

/** The weekly readings of one key result, ending on the current value. */
function readings(plan: KeyResultPlan, key: string, from: DayNumber, anchor: DayNumber, A: DayNumber, born: DayNumber, closed: boolean): Reading[] {
  const r = rng(key);
  const boolean = plan.metric === 'boolean';
  const start = boolean ? 0 : plan.start;
  const target = boolean ? 1 : plan.target;
  const digits = plan.metric === 'percent' ? 1 : 0;
  const lo = Math.min(start, target);
  const hi = Math.max(start, target);
  // Fridays from the quarter's first one to the last that leaves it quiet for its days; the closing reading is the day before the anchor
  const lastFriday = anchor - (plan.quiet ?? (closed ? 5 : 6));
  const fridays: DayNumber[] = [];
  for (let d = from; d <= lastFriday; d++) if (isoWeekday(d) === 5) fridays.push(d);
  const first = fridays[0];
  const finalOn = plan.quiet === undefined ? anchor - 1 : null;
  let seq: { day: DayNumber; value: number }[] = [];
  if (boolean) {
    const flip = plan.doneAgo === undefined ? null : anchor - plan.doneAgo;
    if (first !== undefined) seq.push({ day: first, value: 0 });
    if (flip !== null) seq.push({ day: flip, value: 1 });
    else for (let i = 4; i < fridays.length; i += 4) seq.push({ day: fridays[i] as DayNumber, value: 0 });
    seq.push({ day: finalOn ?? fridays[fridays.length - 1] ?? anchor - 1, value: flip !== null ? 1 : 0 });
  } else {
    let prev = start;
    const n = fridays.length;
    for (const [j, d] of fridays.entries()) {
      if (r.chance(0.12) && j > 0 && j < n - 1) continue;
      const t = (j + 1) / (n + 1);
      let v = start + (plan.now - start) * shapeFraction(plan.shape ?? 'steady', t, r);
      if (plan.wobbles === undefined) v = plan.now >= start ? Math.max(v, prev) : Math.min(v, prev); // counts never go backwards
      v = roundTo(clamp(v, lo, hi), digits);
      prev = v;
      seq.push({ day: d, value: v });
    }
    // the last reading is the current value: on the closing day, or (a quiet one) on its last Friday
    if (finalOn !== null) seq.push({ day: finalOn, value: roundTo(plan.now, digits) });
    else if (seq.length > 0) seq[seq.length - 1] = { day: (seq[seq.length - 1] as { day: DayNumber }).day, value: roundTo(plan.now, digits) };
  }
  // nothing before the goal was made or after the day before the as-of day; one reading on the same day keeps the later
  const latest = Math.min(anchor - 1, A - 1);
  const byDay = new Map<DayNumber, number>();
  for (const s of seq.sort((a, b) => a.day - b.day)) if (s.day > born && s.day <= latest) byDay.set(s.day, s.value);
  if (byDay.size === 0) byDay.set(Math.max(born + 1, Math.min(latest, A - 1)), boolean ? (plan.doneAgo === undefined ? 0 : 1) : roundTo(plan.now, digits));
  seq = [...byDay.entries()].map(([day, value]) => ({ day, value })).sort((a, b) => a.day - b.day);
  const finalStatus = plan.status ?? 'on_track';
  const total = seq.length;
  return seq.map((s, j) => {
    let status: Status;
    if (j === total - 1) status = finalStatus;
    else if (finalStatus === 'on_track') status = 'on_track';
    else if (finalStatus === 'at_risk') status = j >= Math.max(1, Math.trunc(total * 0.55)) ? 'at_risk' : 'on_track';
    else status = j >= Math.trunc(total * 0.75) ? 'off_track' : j >= Math.trunc(total * 0.4) ? 'at_risk' : 'on_track';
    return { ...s, status };
  });
}

/** 05:00 to 11:59 UTC on `day` (10:30 to 17:29 IST), the minute and second varying with the update. */
function instant(day: DayNumber, j: number, ordinal: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${isoDate(day)}T${pad(5 + ((j * 3 + ordinal * 2) % 7))}:${pad((j * 13 + ordinal * 17) % 60)}:${pad((j * 7) % 60)}.000Z`;
}

export function writeShowcase(w: SeedWriter, org: Org): void {
  const A = org.asOf;
  const q = quarterOf(A);
  const last = quarterOf(A, 1);
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const managerOf = (key: string): string => org.managerOn(key, A) ?? 'tech.head';
  // people the seed's own plans already give goals (or targets) keep theirs: more would take their weights past 100 or repeat a metric
  const seededGoals = new Set(PLANS.map((p) => p.key));
  const seededClosed = new Set(PLANS.filter((p) => p.closed !== undefined).map((p) => p.key));
  const seededTargets = new Set(PLANS.filter((p) => p.targets.length > 0).map((p) => p.key));
  const weights = new Map<string, number>();

  const goal = (plan: GoalPlan, n: number, quarter: Quarter, closed: boolean): void => {
    const person = org.id(plan.person);
    const manager = org.id(managerOf(plan.person));
    const key = `${closed ? 'last' : 'now'}.${plan.person}.${n}`;
    const objective = seedId('ws_objective', 'showcase', key);
    const anchor = closed ? quarter.to : A;
    // made two days before the quarter, and a month before today at the latest, so a quarter that has just begun still has history
    const born = closed ? quarter.from - 5 : Math.min(quarter.from - 2, A - 30);
    const submitted = at(born, 16, 20);
    const decided = at(born + 1, 11, 10);
    const rows = plan.keyResults.map((k, i) => {
      const id = seedId('ws_key_result', 'showcase', key, i);
      return { plan: k, id, ordinal: i, created: at(born, 13, 30 + 7 * (i + 1)), readings: readings(k, `showcase|${key}|${i}`, quarter.from, anchor, A, born, closed) };
    });
    const status = rows.reduce<Status>((worst, row) => {
      const s = row.plan.status ?? 'on_track';
      return STATUS_RANK[s] > STATUS_RANK[worst] ? s : worst;
    }, 'on_track');
    const created = at(born, 13, 30);
    // an objective was last touched by its newest update
    const newest = rows.flatMap((row) => row.readings.map((r, j) => instant(r.day, j, row.ordinal))).sort().pop() ?? created;
    const updated = closed ? at(quarter.to, 10) : newest;
    weights.set(`${plan.person}|${quarter.key}`, (weights.get(`${plan.person}|${quarter.key}`) ?? 0) + plan.weight);
    w.insert('ws_objective', {
      id: objective,
      level: 'individual',
      owner_person_id: person,
      title: plan.title,
      description: plan.description ?? '',
      period_key: quarter.key,
      period_from: isoDate(quarter.from),
      period_to: isoDate(quarter.to),
      state: closed ? 'closed' : 'active',
      status,
      weight: plan.weight,
      approval_state: 'approved',
      submitted_at: submitted,
      decided_by_person_id: manager,
      decided_at: decided,
      created_by_person_id: person,
      created_at: created,
      updated_at: updated,
    });
    const log: { at: string; actor: string; action: string; summary: string }[] = [
      { at: created, actor: person, action: 'created', summary: 'Created this objective as a draft' },
      { at: submitted, actor: person, action: 'submitted', summary: 'Submitted it for approval' },
      { at: decided, actor: manager, action: 'approved', summary: 'Approved it' },
    ];
    if (closed) log.push({ at: updated, actor: person, action: 'closed', summary: 'Closed it' });
    for (const row of rows) {
      const k = row.plan;
      const boolean = k.metric === 'boolean';
      const start = boolean ? 0 : k.start;
      const target = boolean ? 1 : k.target;
      const lastReading = row.readings[row.readings.length - 1];
      const current = Math.round((lastReading?.value ?? start) * TH);
      const lastAt = lastReading ? instant(lastReading.day, row.readings.length - 1, row.ordinal) : row.created;
      w.insert('ws_key_result', {
        id: row.id,
        objective_id: objective,
        title: k.title,
        metric: k.metric,
        unit: boolean ? null : (k.unit ?? null),
        start_value: start * TH,
        target_value: target * TH,
        current_value: current,
        weight: TH,
        owner_person_id: person,
        due_on: k.due === undefined ? null : isoDate(A + k.due),
        ordinal: row.ordinal,
        state: 'active',
        created_at: row.created,
        updated_at: lastAt,
      });
      log.push({ at: row.created, actor: person, action: 'key_result_added', summary: `Added the key result "${k.title}"` });
      for (const [j, reading] of row.readings.entries()) {
        const when = instant(reading.day, j, row.ordinal);
        const value = Math.round(reading.value * TH);
        w.insert('ws_kr_update', {
          id: seedId('ws_kr_update', row.id, j),
          key_result_id: row.id,
          value,
          status: reading.status,
          note: j === row.readings.length - 1 ? (k.note ?? '') : '',
          author_person_id: person,
          created_at: when,
        });
        const percent = boolean ? (value >= TH ? 100 : 0) : Math.round(clamp(((value - start * TH) / ((target - start) * TH)) * 100, 0, 100));
        log.push({ at: when, actor: person, action: 'progress_updated', summary: `Updated "${k.title}" to ${percent}% and marked it ${STATUS_WORD[reading.status]}` });
      }
    }
    for (const [j, entry] of log.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).entries()) {
      w.insert('ws_activity', { id: seedId('ws_activity', objective, j), entity_kind: 'objective', entity_id: objective, actor_person_id: entry.actor, action: entry.action, summary: entry.summary, created_at: entry.at });
    }
  };

  const counter = new Map<string, number>();
  const next = (person: string, closed: boolean): number => {
    const k = `${closed ? 'last' : 'now'}|${person}`;
    const n = counter.get(k) ?? 0;
    counter.set(k, n + 1);
    return n;
  };
  for (const plan of GOALS) if (!seededGoals.has(plan.person)) goal(plan, next(plan.person, false), q, false);
  for (const plan of LAST_GOALS) if (!seededClosed.has(plan.person)) goal(plan, next(plan.person, true), last, true);
  for (const [key, sum] of weights) if (sum !== 100) throw new Error(`seed: ${key} has goal weights adding to ${sum}, not 100`);

  // ---- targets
  const elapsed = Math.min(1, (A - q.from + 1) / (q.to - q.from + 1));
  const target = (t: { person: string; metric: string; unit: 'number' | 'percent'; direction: 'higher' | 'lower'; aggregation: 'sum' | 'latest'; cadence: 'weekly' | 'monthly'; target: number }, plan: number, quarter: Quarter, key: string, quiet: number): void => {
    const subject = org.id(t.person);
    const id = seedId('ws_target', 'showcase', key);
    const created = at(quarter.from - 2, 14, 10);
    w.insert('ws_target', {
      id,
      subject_person_id: subject,
      metric_name: t.metric,
      unit: t.unit,
      direction: t.direction,
      aggregation: t.aggregation,
      cadence: t.cadence,
      period_label: quarter.key.replace('-', ' '),
      period_from: isoDate(quarter.from),
      period_to: isoDate(quarter.to),
      target_value: t.target * TH,
      set_by_person_id: org.id(managerOf(t.person)),
      state: 'active',
      created_at: created,
      updated_at: created,
    });
    const r = rng(`showcase|${key}`);
    const lastDay = Math.min(quarter.to, A - 1 - quiet);
    let days: DayNumber[] = [];
    if (t.cadence === 'weekly') {
      // Wednesdays from the second week; a few missed in the middle
      for (let d = quarter.from + 5; d <= lastDay; d++) if (isoWeekday(d) === 3) days.push(d);
      days = days.filter((_, i) => !(i > 0 && i < days.length - 1 && r.chance(0.1)));
    } else {
      // the last working day of each month that has ended
      const [y, m] = isoDate(quarter.from).split('-').map(Number) as [number, number];
      for (let k = 0; k < 12; k++) {
        const index = y * 12 + (m - 1) + k + 1;
        let end = parseIsoDate(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`) - 1;
        while (isoWeekday(end) > 5) end--;
        if (end > lastDay || end > quarter.to) break;
        days.push(end);
      }
    }
    const n = days.length;
    let values: number[];
    if (t.aggregation === 'sum') {
      const parts = days.map(() => 0.75 + r.next() * 0.5);
      const whole = parts.reduce((a, b) => a + b, 0);
      values = parts.map((p) => Math.max(0, Math.round((plan * p) / whole)));
      if (n > 0) {
        values[n - 1] = Math.max(0, (values[n - 1] as number) + (plan - values.reduce((a, b) => a + b, 0)));
        const off = plan - values.reduce((a, b) => a + b, 0);
        if (off !== 0) values[0] = (values[0] as number) + off; // spread a large correction rather than leave a spike on the last entry
      }
    } else {
      // a level that closes in on the plan: up to it for a higher-is-better target, down to it for a ceiling
      const step = Math.abs(plan) * 0.06 * (n - 1);
      const first = t.direction === 'lower' ? plan + step : plan - step;
      values = days.map((_, i) => Math.round(first + ((plan - first) * i) / Math.max(1, n - 1) + (r.next() * 0.8 - 0.4)));
      if (n > 0) values[n - 1] = plan;
    }
    for (const [i, day] of days.entries()) {
      w.insert('ws_target_entry', {
        id: seedId('ws_target_entry', id, i),
        target_id: id,
        entry_on: isoDate(day),
        value: (values[i] as number) * TH,
        note: '',
        entered_by_person_id: subject,
        created_at: at(day, 16, 35 + (day % 20)),
        updated_at: at(day, 16, 35 + (day % 20)),
      });
    }
  };
  for (const t of TARGETS) {
    if (seededTargets.has(t.person)) continue;
    const frac = t.aggregation === 'sum' ? Math.min(1.2, (t.share * elapsed) / REFERENCE_ELAPSED) : t.share;
    target(t, Math.round(t.target * frac), q, `now.${t.person}.${t.metric}`, t.quiet ?? 0);
  }
  for (const [person, metric, goalValue, share] of LAST_TARGETS) {
    if (seededTargets.has(person)) continue;
    target({ person, metric, unit: 'number', direction: 'higher', aggregation: 'sum', cadence: 'weekly', target: goalValue }, Math.round(goalValue * share), last, `last.${person}.${metric}`, 0);
  }
}
