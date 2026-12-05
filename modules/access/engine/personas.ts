// Staging's persona sign-in (08 §A4.1a, WI-LL-55): the seed's personas, by key. The route takes a key, never a
// person id, so only these people can be signed in as. Labels are role labels only (§13.3): no names.
import { AppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import type { Role } from '@pms/policy';

export const PERSONA_TEAMS = ['tech', 'product', 'marketing', 'hr_and_admin', 'edge_cases'] as const;
export type PersonaTeam = (typeof PERSONA_TEAMS)[number];

export interface Persona {
  /** The contracts' Key shape: lower snake case. */
  readonly key: string;
  readonly label: string;
  readonly team: PersonaTeam;
  /** The granted roles the seed gives the persona, for the picker. Relationships aren't roles. */
  readonly roles: readonly Role[];
  /** The seeded person's id: fixed, so the seed and this list agree. */
  readonly personId: string;
}

const KEY = /^[a-z][a-z0-9_]{1,59}$/;
const TEAMS: ReadonlySet<string> = new Set(PERSONA_TEAMS);

export interface PersonaDirectory {
  readonly list: readonly Persona[];
  byKey(key: string): Persona | undefined;
  byPersonId(personId: string): Persona | undefined;
}

/** Checks a list and indexes it. A malformed list is a build fault, so it throws rather than serving part of it. */
export function personaDirectory(list: readonly Persona[]): PersonaDirectory {
  const byKey = new Map<string, Persona>();
  const byPerson = new Map<string, Persona>();
  for (const p of list) {
    const ok = KEY.test(p.key) && TEAMS.has(p.team) && isUuid(p.personId) && p.label.length >= 1 && p.label.length <= 80;
    if (!ok || byKey.has(p.key) || byPerson.has(p.personId)) throw new AppError('INTERNAL', { reason: 'persona_list_invalid' });
    byKey.set(p.key, p);
    byPerson.set(p.personId, p);
  }
  return { list, byKey: (key) => byKey.get(key), byPersonId: (id) => byPerson.get(id) };
}

/**
 * The proposed list for WI-LL-07's seed: §A4.1a's table, one persona per row it asks for *(proposal)*. AG-02's seed
 * creates each person with this id (and their person_ref, roles and relationships), or replaces this file with its
 * own list. A key whose person isn't seeded is refused with the "no access" outcome.
 */
export const PROPOSED_PERSONAS: readonly Persona[] = [
  { key: 'tech_engineer', label: 'Tech engineer', team: 'tech', roles: [], personId: '0c065fc6-c5c6-4097-a29f-71634a840f6f' },
  { key: 'tech_manager', label: "Tech engineer's manager", team: 'tech', roles: [], personId: 'e219b514-f0ba-42df-a43b-9be82328e8ab' },
  { key: 'tech_head', label: 'Tech department head', team: 'tech', roles: [], personId: 'ec220af4-6d70-4353-b874-0b475f12197f' },
  { key: 'product_member', label: 'Product team member', team: 'product', roles: [], personId: '84721172-b71f-4957-b4ef-7737675ff651' },
  { key: 'product_reviewer', label: "Product member's reviewer", team: 'product', roles: [], personId: '2c67a876-e1c9-4a98-a57d-7ce9667a26a4' },
  { key: 'product_head', label: 'Product department head', team: 'product', roles: [], personId: '5371ef88-2e12-4d96-8930-5f7f4f27d6b6' },
  { key: 'marketing_pod_member', label: 'Marketing pod member', team: 'marketing', roles: [], personId: 'bef2c1eb-07de-4044-9bae-d5b8825dd814' },
  { key: 'marketing_pod_manager', label: 'Marketing pod manager', team: 'marketing', roles: [], personId: '33815b1d-d90b-4617-9d0d-2cc0147c8900' },
  { key: 'marketing_head', label: 'Marketing department head', team: 'marketing', roles: [], personId: 'c8625a76-8a5e-4c2b-aae3-5d06d014e184' },
  { key: 'marketing_checkin_member', label: 'Marketing check-in member', team: 'marketing', roles: [], personId: '44ee9c88-236e-4a18-a5a2-fb08d1abc676' },
  { key: 'marketing_checkin_manager', label: "Marketing check-in member's manager", team: 'marketing', roles: [], personId: '52da0422-6dd3-4b63-af3d-e4aa12e41dc9' },
  { key: 'hr_admin_1', label: 'HR admin (first)', team: 'hr_and_admin', roles: ['hr_admin'], personId: 'cd671982-f068-4a64-b035-562e143e077b' },
  { key: 'hr_admin_2', label: 'HR admin (second approver)', team: 'hr_and_admin', roles: ['hr_admin'], personId: '2d165862-1910-4665-aed6-ba5d307d1d22' },
  { key: 'hrbp', label: 'HRBP', team: 'hr_and_admin', roles: ['hrbp'], personId: '02d14677-f553-437e-96bf-5a3537649783' },
  { key: 'hr_sponsor', label: 'HR sponsor', team: 'hr_and_admin', roles: ['hr_sponsor'], personId: '213a87b7-3c5f-4c46-8289-b5da98afedfa' },
  { key: 'system_admin', label: 'System admin', team: 'hr_and_admin', roles: ['system_admin'], personId: 'cbed9b49-0774-4ab8-bc48-8f14800ae973' },
  { key: 'leadership_viewer', label: 'Leadership viewer', team: 'hr_and_admin', roles: ['leadership_viewer'], personId: '4df8591f-7c45-43ce-bfcb-4d9a0fd0284b' },
  { key: 'receiving_manager', label: 'Receiving manager, a move waiting', team: 'edge_cases', roles: [], personId: '5281db04-b624-4a0d-be31-61311f259080' },
  { key: 'on_notice', label: 'Person on notice', team: 'edge_cases', roles: [], personId: '5561b9bc-9f93-4f92-b277-7d71f67fc36b' },
  { key: 'pre_joining', label: 'Joiner before their joining date', team: 'edge_cases', roles: [], personId: '91f01363-6da2-47d1-9f83-3cb30737064a' },
  { key: 'exited', label: 'Exited person', team: 'edge_cases', roles: [], personId: 'b229d77c-2bf4-42fb-a8e9-ac45dd242623' },
];
