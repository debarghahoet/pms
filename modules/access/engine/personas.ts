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
  /** `person.employee_number` of the seeded person (unique): it never leaves the server. */
  readonly employeeNumber: string;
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
