// Cycles (08 §5.1–§5.3; WI-LL-07): each programme's cycles around the as-of day, as JOB-02 schedules them and B-01
// opens them: windows resolved from the published definition (CFG-007's working days, IST days), the roster frozen
// at open with each participant's eligibility and reviewer. The loops (checkins.ts, scorecards.ts, goals.ts) add
// the assignments and the work. `now` is 09:00 IST on the as-of day; every state follows from it.
import { COMPANY_SETTINGS_SEED, type Period, performanceYear, resolveDateRule, type ProgrammeDefinition as Programme, type Window } from '@pms/contracts/config';
import { seedId } from './ids.ts';
import { GO_LIVE_ON, type Org, programmeId, type SeedPerson } from './org.ts';
import { type Definitions, LIVE_COMPONENTS, programmeVersionId } from './programmes.ts';
import type { ProfileKey, ProgrammeKey } from './roster.ts';
import { type DayNumber, isoDate, isoWeekKey, ist, istEnd, istStart, monthKey, parseIsoDate } from './time.ts';
import type { SeedWriter } from './writer.ts';

export type FamilyKey = 'monthly' | 'quarterly' | 'weekly' | 'goals';
export type WindowKey = 'main' | 'self_review' | 'manager_review' | 'one_on_one' | 'actuals_import' | 'work_ethics' | 'goal_setting' | 'goal_review';
export type AssignmentKind = 'checkin' | 'self_review' | 'manager_review' | 'one_on_one' | 'weekly_review' | 'goal_setting' | 'goal_review';
export type Eligibility = 'eligible' | 'conversation_only' | 'ineligible_tenure' | 'on_notice';
type State = 'scheduled' | 'open' | 'closed';

/** One assignment a family gives each participant (§5.3), on its window. */
export interface FamilyComponent {
  readonly key: string;
  readonly kind: AssignmentKind;
  readonly window: WindowKey;
  readonly actor: 'self' | 'reviewer';
}

interface Family {
  readonly key: FamilyKey;
  readonly cycleKind: 'checkin' | 'review' | 'weekly' | 'goals';
  readonly windows: readonly { readonly key: WindowKey; readonly rule: Window }[];
  readonly components: readonly FamilyComponent[];
  readonly periods: (fy: number) => readonly Period[];
  readonly periodKey: (p: Period, fy: number) => string;
  /** Interns' eligibility (CFG-082, or the component's own) and the conversation tenure (CFG-081, or the component's). */
  readonly interns: 'conversation_only' | 'eligible';
  readonly fromDay: number;
}

export interface SeedWindow {
  readonly id: string;
  readonly key: WindowKey;
  readonly openAt: string;
  readonly dueAt: string;
  readonly closeAt: string;
  readonly openDay: DayNumber;
  readonly dueDay: DayNumber;
  readonly closeDay: DayNumber;
  readonly state: State;
}

export interface Participant {
  readonly person: SeedPerson;
  readonly eligibility: Eligibility;
  /** The reviewer frozen at open (§5.3): the pod managers' override, else the primary manager. */
  readonly reviewer: string;
  readonly profile: ProfileKey | undefined;
}

export interface SeedCycle {
  readonly id: string;
  readonly programme: ProgrammeKey;
  readonly family: FamilyKey;
  readonly components: readonly FamilyComponent[];
  readonly periodKey: string;
  readonly period: Period;
  readonly state: State;
  readonly openDay: DayNumber;
  readonly openedAt: string | null;
  readonly windows: ReadonlyMap<WindowKey, SeedWindow>;
  readonly participants: readonly Participant[];
}

const SETTINGS = COMPANY_SETTINGS_SEED;
const CALENDAR = SETTINGS.calendar;
const year = (fy: number) => performanceYear(CALENDAR, fy);
const quarterKey = (p: Period, fy: number) => `FY${fy}-Q${year(fy).quarters.findIndex((q) => q.start === p.start) + 1}`;

/** The goals family's windows *(inferred: D26 gives no dates)*: goals set in the quarter's first two weeks, judged
 * from nine days before its end, as Product's reviews are. */
const GOAL_WINDOWS: readonly { key: WindowKey; rule: Window }[] = [
  { key: 'goal_setting', rule: { open: 'period_start', due: 'period_start+14d', grace: '0d' } },
  { key: 'goal_review', rule: { open: 'period_end-9d', due: 'period_end+20d', grace: '0d' } },
];

function families(def: Programme, live: readonly string[]): Family[] {
  const out: Family[] = [];
  const base = { interns: SETTINGS.eligibility.interns === 'conversation_only' ? 'conversation_only' : 'eligible', fromDay: SETTINGS.eligibility.conversationFromDay } as const;
  const monthly = def.components.filter((c) => c.type === 'checkin' && c.cadence === 'monthly' && live.includes(c.key));
  for (const c of monthly) {
    if (c.type !== 'checkin' || !c.window) continue;
    out.push({ ...base, key: 'monthly', cycleKind: 'checkin', windows: [{ key: 'main', rule: c.window }], components: [{ key: c.key, kind: 'checkin', window: 'main', actor: 'reviewer' }], periods: (fy) => year(fy).months, periodKey: (p) => monthKey(p.start) });
  }
  const reviews = def.components.flatMap((c) => (c.type === 'review' && live.includes(c.key) ? [c] : []));
  if (reviews.length > 0) {
    const kindOf = { self: 'self_review', manager: 'manager_review', one_on_one: 'one_on_one' } as const;
    out.push({
      ...base,
      key: 'quarterly',
      cycleKind: 'review',
      windows: reviews.map((c) => ({ key: kindOf[c.role], rule: c.window })),
      components: reviews.map((c) => ({ key: c.key, kind: kindOf[c.role], window: kindOf[c.role], actor: c.role === 'self' ? 'self' : 'reviewer' })),
      periods: (fy) => year(fy).quarters,
      periodKey: quarterKey,
    });
  }
  for (const c of def.components) {
    if (c.type !== 'kpi_scorecard' || !live.includes(c.key)) continue;
    const close = { close: c.windows.close };
    out.push({
      key: 'weekly',
      cycleKind: 'weekly',
      windows: [
        { key: 'actuals_import', rule: { ...c.windows.actualsEntry, ...close } },
        { key: 'work_ethics', rule: { ...c.windows.workEthics, ...close } },
      ],
      components: [{ key: c.key, kind: 'weekly_review', window: 'work_ethics', actor: 'reviewer' }],
      periods: (fy) => year(fy).weeks,
      periodKey: (p) => isoWeekKey(p.start),
      interns: c.eligibility.interns === 'exclude' ? 'conversation_only' : 'eligible',
      fromDay: c.eligibility.conversationFromDay ?? base.fromDay,
    });
  }
  if (def.goals) {
    out.push({
      ...base,
      key: 'goals',
      cycleKind: 'goals',
      windows: GOAL_WINDOWS,
      components: [
        { key: 'goal_setting', kind: 'goal_setting', window: 'goal_setting', actor: 'reviewer' },
        { key: 'goal_review', kind: 'goal_review', window: 'goal_review', actor: 'reviewer' },
      ],
      periods: (fy) => year(fy).quarters,
      periodKey: quarterKey,
    });
  }
  return out;
}

/** How many of each family's periods to seed: the latest that have opened by now, and the next one scheduled.
 * Product's reviews hold their content in records the seed doesn't write yet, so only a review cycle still open
 * is seeded, with its assignments pending or missed (assignments.ts). */
const OPENED: Readonly<Record<FamilyKey, number>> = { monthly: 3, quarterly: 1, weekly: 4, goals: 2 };
const KEEP_CLOSED: Readonly<Record<FamilyKey, boolean>> = { monthly: true, quarterly: false, weekly: true, goals: true };

function resolve(rule: string, period: Period, weekly: boolean): DayNumber {
  const r = resolveDateRule(rule, period, weekly);
  if (r === 'weekday_outside_weekly' || r.anchor !== 'period') throw new Error(`seed: cannot resolve ${rule}`);
  return r.day;
}

const days = (value: string) => Number.parseInt(value, 10);

/** Writes the cycles, windows and frozen rosters of every live family, and returns them for the loops. */
export function writeCycles(w: SeedWriter, org: Org, defs: Definitions): SeedCycle[] {
  const A = org.asOf;
  const now = ist(A, 9, 0);
  const fy = Number.parseInt(isoDate(A).slice(0, 4), 10) - (Number.parseInt(isoDate(A).slice(5, 7), 10) < CALENDAR.performanceYearStartMonth ? 1 : 0);
  const scheduledFrom = parseIsoDate(GO_LIVE_ON) + 3;
  const cycles: SeedCycle[] = [];

  for (const [programme, def] of defs.programmes) {
    for (const family of families(def, LIVE_COMPONENTS[programme])) {
      const weekly = family.key === 'weekly';
      const planned = family.periods(fy).map((period) => {
        const windows = family.windows.map(({ key, rule }) => {
          const open = resolve(rule.open, period, weekly);
          const due = resolve(rule.due, period, weekly);
          const grace = days(rule.grace);
          const close = rule.close ? resolve(rule.close, period, weekly) : due + grace;
          return { key, open, due, grace, close };
        });
        return { period, windows, openDay: Math.min(...windows.map((x) => x.open)) };
      });
      const opened = planned.filter(
        (p) => istStart(p.openDay) <= now && (KEEP_CLOSED[family.key] || istEnd(Math.max(...p.windows.map((x) => x.close))) > now),
      );
      const chosen = [...opened.slice(-OPENED[family.key]), ...planned.filter((p) => istStart(p.openDay) > now).slice(0, 1)];
      for (const { period, windows: ws, openDay } of chosen) {
        const periodKey = family.periodKey(period, fy);
        const id = seedId('cycle', programme, family.key, periodKey);
        const windows = new Map<WindowKey, SeedWindow>();
        for (const x of ws) {
          const openAt = istStart(x.open);
          const closeAt = istEnd(x.close);
          const state: State = now < openAt ? 'scheduled' : now < closeAt ? 'open' : 'closed';
          const win: SeedWindow = { id: seedId('cycle_window', id, x.key), key: x.key, openAt, dueAt: istEnd(x.due), closeAt, openDay: x.open, dueDay: x.due, closeDay: x.close, state };
          windows.set(x.key, win);
        }
        const all = [...windows.values()];
        const state: State = all.every((x) => x.state === 'scheduled') ? 'scheduled' : all.every((x) => x.state === 'closed') ? 'closed' : 'open';
        const openedAt = state === 'scheduled' ? null : istStart(openDay);
        const closedAt = state === 'closed' ? all.map((x) => x.closeAt).sort().at(-1) ?? null : null;
        const created = ist(Math.max(scheduledFrom, openDay - 92), 0, 5); // JOB-02's 92-day horizon, hourly at :05
        const versionOf = (s: State) => (s === 'scheduled' ? 1 : s === 'open' ? 2 : 3);
        w.insert('cycle', {
          id,
          programme_id: programmeId(programme),
          programme_version_id: programmeVersionId(programme),
          company_settings_version_id: org.settingsId,
          family_key: family.key,
          kind: family.cycleKind,
          period_key: periodKey,
          period_from: isoDate(period.start),
          period_to: isoDate(period.end),
          reference_on: isoDate(openDay),
          state,
          roster_frozen_at: openedAt,
          opened_at: openedAt,
          closed_at: closedAt,
          created_at: created,
          updated_at: closedAt ?? openedAt ?? created,
          version: versionOf(state),
        });
        for (const x of ws) {
          const win = windows.get(x.key);
          if (!win) continue;
          w.insert('cycle_window', {
            id: win.id,
            cycle_id: id,
            window_key: x.key,
            open_at: win.openAt,
            due_at: win.dueAt,
            grace_until: x.grace > 0 ? istEnd(x.due + x.grace) : null,
            close_at: win.closeAt,
            state: win.state,
            created_at: created,
            updated_at: win.state === 'closed' ? win.closeAt : win.state === 'open' ? win.openAt : created,
            version: versionOf(win.state),
          });
        }
        const participants = openedAt ? roster(org, programme, family, openDay) : [];
        for (const p of participants) {
          const s = p.person.spec;
          w.insert('cycle_participant', {
            cycle_id: id,
            subject_person_id: p.person.id,
            department_id: org.deptId[s.dept],
            pod_id: s.pod ? org.podId[s.pod] : null,
            primary_manager_id: s.manager ? org.id(org.managerOn(s.key, openDay) ?? s.manager) : null,
            accountable_person_id: org.id(p.reviewer),
            department_head_id: org.id(org.headOf(s.dept)),
            employment_type: s.type,
            joined_on: p.person.joinedOn,
            tenure_days: openDay - parseIsoDate(p.person.joinedOn),
            profile_key: p.profile ?? null,
            eligibility: p.eligibility,
            frozen_at: openedAt,
            created_at: openedAt,
            updated_at: openedAt,
          });
        }
        cycles.push({ id, programme, family: family.key, components: family.components, periodKey, period, state, openDay, openedAt, windows, participants });
      }
    }
  }
  return cycles;
}

/** The programme's population on the day its cycle opened, with eligibility (§5.1, D6) and the frozen reviewer. */
function roster(org: Org, programme: ProgrammeKey, family: Family, day: DayNumber): Participant[] {
  const out: Participant[] = [];
  for (const person of org.people) {
    const s = person.spec;
    if (s.programme !== programme || person.status === 'pre_joining') continue;
    if (parseIsoDate(person.joinedOn) > day || (person.exitedOn !== null && parseIsoDate(person.exitedOn) < day)) continue;
    const reviewer = s.profile === 'pod_manager' ? 'marketing.head' : org.managerOn(s.key, day);
    if (!reviewer) throw new Error(`seed: ${s.key} has no reviewer on ${isoDate(day)}`);
    const eligibility: Eligibility =
      person.onNoticeSince !== null && parseIsoDate(person.onNoticeSince) <= day
        ? 'on_notice'
        : s.type === 'intern' && family.interns === 'conversation_only'
          ? 'conversation_only'
          : day - parseIsoDate(person.joinedOn) < family.fromDay
            ? 'ineligible_tenure'
            : 'eligible';
    out.push({ person, eligibility, reviewer, profile: s.profile });
  }
  return out;
}
