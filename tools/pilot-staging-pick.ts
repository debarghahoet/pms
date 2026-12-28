// Which imported person each persona slot signs in as, chosen by the shape of the team only (tools/pilot-staging-personas.mjs). For each of
// Tech, Product and Marketing: the head (the department's head, else the top of its tree), a manager with two or more direct reports who is
// not the head, and one of that manager's reports who has none.
import { demoTeam, type DemoTeam } from '../db/seed/pilot-demo.ts';

export interface PickPerson {
  readonly id: string;
  readonly email: string;
  readonly departmentName: string | null;
  readonly managerId: string | null;
  readonly isHead: boolean;
}

export interface PersonaPick {
  readonly slot: string;
  /** Absent when nobody in the team has the shape the slot needs. */
  readonly person?: PickPerson;
  readonly reports: number;
}

const SLOTS: Readonly<Record<DemoTeam, { head: string; manager: string; member: string }>> = {
  tech: { head: 'tech_head', manager: 'tech_manager', member: 'tech_engineer' },
  product: { head: 'product_head', manager: 'product_reviewer', member: 'product_member' },
  marketing: { head: 'marketing_head', manager: 'marketing_manager', member: 'marketing_member' },
};

export function pickPersonas(people: readonly PickPerson[]): readonly PersonaPick[] {
  const reports = new Map<string, PickPerson[]>();
  for (const p of people) if (p.managerId !== null) reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p]);
  const count = (p: PickPerson) => reports.get(p.id)?.length ?? 0;
  /** Everyone below `p`; `seen` stops a loop in the data. */
  const below = (p: PickPerson, seen = new Set<string>([p.id])): number =>
    (reports.get(p.id) ?? []).filter((r) => !seen.has(r.id)).reduce((n, r) => n + 1 + below(r, seen.add(r.id)), 0);
  const byId = (a: PickPerson, b: PickPerson) => (a.id < b.id ? -1 : 1);

  return (Object.keys(SLOTS) as DemoTeam[]).flatMap((team) => {
    const members = people.filter((p) => demoTeam(p.departmentName) === team);
    const inTeam = new Set(members.map((p) => p.id));
    const tops = members.filter((p) => p.managerId === null || !inTeam.has(p.managerId));
    const head = members.filter((p) => p.isHead).sort(byId)[0] ?? [...tops].sort((a, b) => below(b) - below(a) || byId(a, b))[0];
    const leaves = (p: PickPerson) => (reports.get(p.id) ?? []).filter((r) => count(r) === 0 && r.id !== head?.id && inTeam.has(r.id));
    // A manager with two or more reports, or failing that one; failing both, the member reports to the head.
    const managers = (least: number) => members.filter((p) => p.id !== head?.id && count(p) >= least && leaves(p).length > 0).sort((a, b) => count(b) - count(a) || byId(a, b));
    const manager = managers(2)[0] ?? managers(1)[0];
    const under = manager ?? head;
    const member = under === undefined ? undefined : [...leaves(under)].sort(byId)[0];
    const slot = (name: string, person: PickPerson | undefined): PersonaPick => (person === undefined ? { slot: name, reports: 0 } : { slot: name, person, reports: count(person) });
    return [slot(SLOTS[team].head, head), slot(SLOTS[team].manager, manager), slot(SLOTS[team].member, member)];
  });
}

/** PERSONA_EMAILS: `{ personaKey: workEmail }` for the slots somebody fills. */
export function personaEmailsJson(picks: readonly PersonaPick[]): string {
  return JSON.stringify(Object.fromEntries(picks.flatMap((p) => (p.person === undefined ? [] : [[p.slot, p.person.email]]))));
}
