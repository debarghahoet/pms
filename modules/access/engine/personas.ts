// Staging's persona sign-in (08 §A4.1a, WI-LL-55): the seed's personas (db/seed/personas.ts), by key. The route takes
// a key, never a person id, so only these people can be signed in as. Labels are role labels only (§13.3): no names.
import { PERSONA_TEAMS, type PersonaTeam } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import type { Role } from '@pms/policy';

export interface Persona {
  /** API-163's `Persona` (contracts), plus the employee number of the person it signs in as. */
  readonly key: string;
  readonly label: string;
  readonly team: PersonaTeam;
  /** The roles the seed grants the person, for the picker; relationships aren't roles. */
  readonly roles: readonly Role[];
  /** `person.employee_number` of the seeded person (unique). The persona routes never send it, and no write path can give it to anyone (`isPersonaCode`). */
  readonly employeeNumber: string;
  /** Exists only through PERSONA_EMAILS: hidden and unusable while its key is unmapped. */
  readonly mappedOnly?: true;
  /** Made by the admins-only seed (db/seed/admins.ts), so it stays in the picker when PERSONA_EMAILS maps real people. */
  readonly keptWithRealPeople?: true;
}

/**
 * A company code in the shape the seed gives its personas (`SYN-T107`, `MAPPED-...`). An unmapped persona signs in as whoever holds
 * its code, so no admin's or Keka's write may give one: only the seed writes them, directly.
 */
export function isPersonaCode(code: string): boolean {
  return /^(?:SYN-[A-Z]\d{3}$|MAPPED-)/i.test(code);
}

/** What a mapped slot is called: the seed's label names a synthetic person and their reports, which a real one isn't. */
const MAPPED_LABELS: Readonly<Record<string, string>> = {
  tech_engineer: 'Tech member',
  tech_manager: 'Tech manager',
  tech_head: 'Tech head',
  product_member: 'Product member',
  product_reviewer: 'Product manager',
  product_head: 'Product head',
  marketing_member: 'Marketing member',
  marketing_manager: 'Marketing manager',
  marketing_head: 'Marketing head',
};

/**
 * The staging secret PERSONA_EMAILS (JSON `{ personaKey: workEmail }`) as a map, emails lower case. Absent is no mapping; so is anything
 * that isn't such an object, which is `null` for the caller to log (never the value: it holds real addresses).
 */
export function personaEmails(raw: string | undefined): ReadonlyMap<string, string> | null {
  if (raw === undefined || raw.trim() === '') return new Map();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (!entries.every((e): e is [string, string] => typeof e[1] === 'string' && e[1].includes('@'))) return null;
  return new Map(entries.map(([key, email]) => [key, email.trim().toLowerCase()]));
}

/**
 * The picker's list: mapped-only personas only when mapped, and a mapped slot under its own label, with no roles claimed for a real
 * person. Once PERSONA_EMAILS maps anyone, staging holds real people and the seed's synthetic teams are gone, so only the mapped slots
 * and the admins-only seed's personas are listed: any other button would only answer 403.
 */
export function listedPersonas(list: readonly Persona[], emails: ReadonlyMap<string, string>): readonly Persona[] {
  const real = emails.size > 0;
  return list
    .filter((p) => p.mappedOnly !== true || emails.has(p.key))
    .filter((p) => !real || emails.has(p.key) || p.keptWithRealPeople === true)
    .map((p) => (emails.has(p.key) ? { ...p, label: MAPPED_LABELS[p.key] ?? p.label, roles: [] } : p));
}

const KEY = /^[a-z][a-z0-9_]{1,59}$/;
const TEAMS: ReadonlySet<string> = new Set(PERSONA_TEAMS);

export interface PersonaDirectory {
  readonly list: readonly Persona[];
  byKey(key: string): Persona | undefined;
  byEmployeeNumber(employeeNumber: string): Persona | undefined;
}

/** Checks a list and indexes it. A malformed list is a build fault, so it throws rather than serving part of it. */
export function personaDirectory(list: readonly Persona[]): PersonaDirectory {
  const byKey = new Map<string, Persona>();
  const byNumber = new Map<string, Persona>();
  for (const p of list) {
    const ok = KEY.test(p.key) && TEAMS.has(p.team) && p.employeeNumber.trim() !== '' && p.label.length >= 1 && p.label.length <= 120;
    if (!ok || byKey.has(p.key) || byNumber.has(p.employeeNumber)) throw new AppError('INTERNAL', { reason: 'persona_list_invalid' });
    byKey.set(p.key, p);
    byNumber.set(p.employeeNumber, p);
  }
  return { list, byKey: (key) => byKey.get(key), byEmployeeNumber: (n) => byNumber.get(n) };
}
