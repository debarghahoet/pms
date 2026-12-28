// Generic names for staging's imported people (owner, 28 Dec: staging shows no names from Keka). Each Keka-linked person gets
// "<Team> Head", "<Team> Manager NN" or "<Team> Member NN" by their place in the tree, and a matching address at example.test,
// which no mail can reach. Someone who already has a generic name keeps it, so a rerun after a later import only names the new.

export interface NamePerson {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly departmentName: string | null;
  readonly isHead: boolean;
  readonly reports: number;
}

export interface GenericName {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export const GENERIC_DOMAIN = 'example.test';

const TEAMS: Readonly<Record<string, string>> = { 'Tech & Engineering': 'Tech', Product: 'Product', 'Ads & Marketing': 'Marketing' };
const GENERIC = /^(?:[A-Za-z][A-Za-z &]* )?(?:Head|Manager|Member|Person)(?: \d{2,3})?$/;

/** The short team word, the department's own name for any other, or none outside a department. */
export function teamWord(departmentName: string | null): string | null {
  if (departmentName === null) return null;
  return TEAMS[departmentName] ?? (departmentName.replace(/[^A-Za-z &]/g, '').trim() || null);
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '');

/** Given by this tool: a role-shaped name, and exactly the address that name makes (Keka holds no address at example.test). */
export const isGeneric = (p: Pick<NamePerson, 'name' | 'email'>): boolean => GENERIC.test(p.name) && p.email === `${slug(p.name)}@${GENERIC_DOMAIN}`;

/** The renames to make: everyone not yet generic, numbered after the numbers already taken for the same label. */
export function genericNames(people: readonly NamePerson[]): readonly GenericName[] {
  const taken = new Set(people.filter(isGeneric).map((p) => p.name));
  const next = new Map<string, number>();
  const label = (p: NamePerson): string => {
    const team = teamWord(p.departmentName);
    const role = p.isHead && team !== null ? 'Head' : p.reports > 0 ? 'Manager' : team === null ? 'Person' : 'Member';
    return team === null ? role : `${team} ${role}`;
  };
  const out: GenericName[] = [];
  for (const p of [...people].filter((q) => !isGeneric(q)).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const base = label(p);
    let name = base;
    if (!base.endsWith('Head') || taken.has(base)) {
      let n = next.get(base) ?? 1;
      while (taken.has(`${base} ${String(n).padStart(2, '0')}`)) n += 1;
      name = `${base} ${String(n).padStart(2, '0')}`;
      next.set(base, n + 1);
    }
    taken.add(name);
    out.push({ id: p.id, name, email: `${slug(name)}@${GENERIC_DOMAIN}` });
  }
  return out;
}
