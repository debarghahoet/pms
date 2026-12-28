// Demo KPIs and check-ins for the real people a staging imported from Keka (tools/pilot-demo-kpis.mjs; never part of a deploy or a seed).
// Only KPIs, their check-ins and the three teams' default periods: no ratings, no self feedback and no notifications, because those would
// read as things a real colleague's manager said or did. The people are only their ids, department names and managers' ids. Insert-only and
// deterministic by person id, with the same text pools and sealing as the synthetic demo (pilot-bulk.ts).
import { periodIdOf, periodOf, type PilotCheckinKind, type PilotPeriodKind } from '../../packages/contracts/api/pilot-periods.ts';
import { rng, seedId } from './ids.ts';
import { at, monthId, monthStart, noteText } from './pilot.ts';
import { BULK_TEAMS } from './pilot-bulk.ts';
import { type DayNumber, isoDate, parseIsoDate } from './time.ts';
import { sealedRow, SeedWriter } from './writer.ts';

export type DemoTeam = 'tech' | 'product' | 'marketing';

export interface DemoPerson {
  readonly id: string;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
  readonly managerId: string | null;
  /** 'YYYY-MM-DD', when known: nothing of theirs is dated before it (a manager under three months joined recently). */
  readonly joinedOn?: string | null;
}

/** Each team's defaults for new KPIs: monthly rating and check-ins for Tech and Marketing, quarterly for Product. */
export const DEMO_DEFAULTS: Readonly<Record<DemoTeam, { period: PilotPeriodKind; checkin: PilotCheckinKind }>> = {
  tech: { period: 'monthly', checkin: 'monthly' },
  product: { period: 'quarterly', checkin: 'quarterly' },
  marketing: { period: 'monthly', checkin: 'monthly' },
};

/** Which of the three teams a department is, by its Keka name ("Tech & Engineering", "Product", "Ads & Marketing"); none for any other. */
export function demoTeam(departmentName: string | null): DemoTeam | null {
  if (departmentName === null) return null;
  if (/marketing/i.test(departmentName)) return 'marketing';
  if (/\btech\b|engineering/i.test(departmentName)) return 'tech';
  return /product/i.test(departmentName) ? 'product' : null;
}

export interface DemoCounts {
  readonly people: number;
  readonly kpis: number;
  readonly assigned: number;
  readonly own: number;
  readonly checkins: number;
  readonly departments: number;
}

const roll = (key: string, n: number): number => rng(`pilot-demo|${key}`).int(0, n - 1);
const pick = <T>(pool: readonly T[], n: number): T => pool[((n % pool.length) + pool.length) % pool.length] as T;

/** `updatedBy` is who the departments' defaults are written as (a seeded HR admin); `asOf` is today, and nothing is dated after it. */
export function writePilotDemo(people: readonly DemoPerson[], asOf: string, updatedBy: string): { readonly writer: SeedWriter; readonly counts: DemoCounts } {
  const w = new SeedWriter();
  const A = parseIsoDate(asOf);
  const last = (A - 1) as DayNumber;
  const clamp = (day: DayNumber): DayNumber => Math.min(day, last) as DayNumber;
  const sealedOn = isoDate(A);
  const here = new Set(people.map((p) => p.id));
  // by id, so the same people give the same rows whatever order they were read in
  const members = people
    .flatMap((p) => {
      const team = demoTeam(p.departmentName);
      return team === null || p.departmentId === null ? [] : [{ ...p, team, departmentId: p.departmentId }];
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const departments = new Map(members.map((p) => [p.departmentId, p.team]));
  for (const [departmentId, team] of departments) {
    w.insert('pilot_department_period', { org_unit_id: departmentId, ...DEMO_DEFAULTS[team], updated_by: updatedBy, created_at: at((A - 20) as DayNumber), updated_at: at((A - 20) as DayNumber) }, 'content');
  }

  let assigned = 0;
  let own = 0;
  let checkins = 0;
  for (const person of members) {
    if (person.joinedOn && parseIsoDate(person.joinedOn) > last) continue;
    const plan = BULK_TEAMS[person.team];
    const { period, checkin } = DEMO_DEFAULTS[person.team];
    const manager = person.managerId !== null && here.has(person.managerId) ? person.managerId : null;
    const start = roll(`${person.id}|start`, 1000);
    const assignedCount = manager === null ? 0 : 2 + (roll(`${person.id}|count`, 3) === 0 ? 1 : 0);
    const ownRoll = roll(`${person.id}|own`, 10);
    const ownCount = ownRoll < 8 ? 1 : ownRoll === 8 && assignedCount > 0 ? 0 : 2;
    const kpis = [
      ...Array.from({ length: assignedCount }, (_, k) => ({ text: pick(plan.assigned, start + k), by: manager as string })),
      ...Array.from({ length: ownCount }, (_, k) => ({ text: pick(plan.own, start + k), by: person.id })),
    ];
    for (const [n, kpi] of kpis.entries()) {
      const id = seedId('pilot_kpi', 'demo', person.id, kpi.text.title);
      // made early in the month before last (or before the last period that ended, for a quarter), so each month below is one it existed in
      const current = periodOf(periodIdOf(period, monthId(A, 0))) as NonNullable<ReturnType<typeof periodOf>>;
      const joined = person.joinedOn ? parseIsoDate(person.joinedOn) : null;
      const madeOn = Math.max(Math.min(monthStart(A, 2), parseIsoDate(`${current.first}-01`)) + 3, joined ?? 0) as DayNumber;
      const origin = kpi.by === person.id ? 'own' : 'assigned';
      if (origin === 'own') own++;
      else assigned++;
      w.insert(
        'pilot_kpi',
        {
          id,
          person_id: person.id,
          origin,
          created_by: kpi.by,
          title: kpi.text.title,
          description_ct: sealedRow('pilot_kpi', 'description_ct', id, 1, kpi.text.description, sealedOn),
          state: 'active',
          period,
          checkin,
          closed_at: null,
          created_at: at(clamp(madeOn), 11, 0),
          updated_at: at(clamp(madeOn), 11, 0),
        },
        'content',
      );
      // the two months before this one, and this one for seven in ten (once a day of it has passed)
      const thisMonth = roll(`${id}|now`, 10) < 7 && monthStart(A, 0) <= last;
      for (const back of [2, 1, ...(thisMonth ? [0] : [])]) {
        const month = monthId(A, back);
        const day = Math.max(monthStart(A, back) + (back === 0 ? 11 : 24), madeOn) as DayNumber;
        // never before the KPI was made (so never before they joined), and only in its own month
        if (day > last || monthId(day) !== month) continue;
        const written = at(clamp(day), 17, 0);
        checkins++;
        w.insert(
          'pilot_kpi_month',
          { kpi_id: id, month, self_ct: sealedRow('pilot_kpi_month', 'self_ct', `${id}:${month}`, 1, noteText(start + n + back), sealedOn), self_at: written, created_at: written, updated_at: written },
          'content',
        );
      }
    }
  }
  return { writer: w, counts: { people: members.length, kpis: assigned + own, assigned, own, checkins, departments: departments.size } };
}
