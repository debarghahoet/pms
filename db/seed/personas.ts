// The personas staging's persona sign-in offers (08 §A2 "Personas", §A4.1a; WI-LL-55). Each one signs in as the
// seeded person with its employee number; the route never takes a person id. Role labels only, no names (§13.3).
// This file imports nothing, so a Worker can bundle it. API-163 sends `{ key, label, team, roles }` for each entry,
// the shape of `Persona` in @pms/contracts/api (persona.ts); `employeeNumber` stays on the server, where API-164
// finds the person by it. db/seed's tests check every persona against the seed.

/** The reserved domain every seeded work email uses (RFC 2606's `.example`; 08 §13.3: no real email domain). */
export const SEED_EMAIL_DOMAIN = 'synthetic.example';

/** §A4.1a's areas, in the picker's order: `PERSONA_TEAMS` in @pms/contracts/api. */
export type SeedPersonaTeam = 'tech' | 'product' | 'marketing' | 'hr_and_admin' | 'edge_cases';

/** A granted role (`role_grant.role`, `ROLE` in the enums). */
export type SeedPersonaRole = 'hr_admin' | 'hrbp' | 'programme_owner' | 'leadership_viewer' | 'system_admin' | 'hr_sponsor' | 'tech_lead';

export interface SeedPersona {
  /** `Key`: lowercase snake case, 2 to 60 characters. */
  readonly key: string;
  /** A role label of up to 120 characters: the seeded person's display name, then the relationship that matters. */
  readonly label: string;
  readonly team: SeedPersonaTeam;
  /** Every role the person holds by an active grant, often none: managers, reviewers, department heads and pod
   * members are so through the seeded relationships, which the label names. */
  readonly roles: readonly SeedPersonaRole[];
  /** `person.employee_number` of the seeded person the persona signs in as: one persona per person. */
  readonly employeeNumber: string;
  /** Only in the picker, and only signs in, when the staging secret PERSONA_EMAILS maps its key to a person's work email. */
  readonly mappedOnly?: true;
  /** Made by the admins-only seed (db/seed/admins.ts), so it stays in the picker when PERSONA_EMAILS maps real people. */
  readonly keptWithRealPeople?: true;
}

/** §A4.1a's table, in its order: at least these, covering every role in all three teams' loops. */
export const PERSONAS: readonly SeedPersona[] = [
  // Tech: monthly check-ins
  { key: 'tech_engineer', label: 'Tech Engineer 07, reports to Tech Manager A', team: 'tech', roles: [], employeeNumber: 'SYN-T107' },
  { key: 'tech_manager', label: 'Tech Manager A, manages Tech Engineer 07', team: 'tech', roles: [], employeeNumber: 'SYN-T002' },
  { key: 'tech_head', label: 'Tech Head, department head and Tech lead', team: 'tech', roles: ['programme_owner', 'tech_lead'], employeeNumber: 'SYN-T001' },
  // Product: quarterly goals and 1:1s (D26)
  { key: 'product_member', label: 'Product Member 01, reviewed by Product Manager A', team: 'product', roles: [], employeeNumber: 'SYN-P101' },
  { key: 'product_reviewer', label: 'Product Manager A, reviews Product Member 01', team: 'product', roles: [], employeeNumber: 'SYN-P002' },
  { key: 'product_head', label: 'Product Head, department head', team: 'product', roles: ['programme_owner'], employeeNumber: 'SYN-P001' },
  // Marketing: weekly scorecards entered by pod managers (D10); check-ins (D9)
  { key: 'pod_member', label: 'Pod A Member 01, a media buyer in Pod A', team: 'marketing', roles: [], employeeNumber: 'SYN-M101' },
  { key: 'pod_manager', label: 'Pod Manager A, enters the weekly actuals for Pod A', team: 'marketing', roles: [], employeeNumber: 'SYN-M002' },
  { key: 'marketing_head', label: 'Marketing Head, department head', team: 'marketing', roles: ['programme_owner'], employeeNumber: 'SYN-M001' },
  { key: 'marketing_checkin_member', label: 'Marketing Content 01, in monthly check-ins', team: 'marketing', roles: [], employeeNumber: 'SYN-M161' },
  { key: 'marketing_checkin_manager', label: 'Marketing Content Lead, manages Marketing Content 01', team: 'marketing', roles: [], employeeNumber: 'SYN-M005' },
  // HR and administration: Company settings, the people load and its approval, the team-change feed (D5, D10, D50)
  { key: 'hr_admin_a', label: 'HR Admin A, uploads the people load', team: 'hr_and_admin', roles: ['hr_admin', 'programme_owner'], employeeNumber: 'SYN-H002', keptWithRealPeople: true },
  { key: 'hr_admin_b', label: 'HR Admin B, approves what HR Admin A submits', team: 'hr_and_admin', roles: ['hr_admin'], employeeNumber: 'SYN-H003', keptWithRealPeople: true },
  { key: 'hrbp', label: 'HR Business Partner, for Tech, Product and Marketing', team: 'hr_and_admin', roles: ['hrbp'], employeeNumber: 'SYN-H004', keptWithRealPeople: true },
  { key: 'hr_sponsor', label: 'HR Sponsor, head of People Operations', team: 'hr_and_admin', roles: ['hr_sponsor'], employeeNumber: 'SYN-H001', keptWithRealPeople: true },
  { key: 'system_admin', label: 'Tech System Admin', team: 'hr_and_admin', roles: ['system_admin'], employeeNumber: 'SYN-T007' },
  { key: 'leadership_viewer', label: 'Leadership Member A, Leadership viewer', team: 'hr_and_admin', roles: ['leadership_viewer'], employeeNumber: 'SYN-L001', keptWithRealPeople: true },
  // Edge cases: acceptance (D50); AZ-19; the outcome pages
  { key: 'receiving_manager', label: 'Tech Manager B, with a move waiting to accept', team: 'edge_cases', roles: [], employeeNumber: 'SYN-T003' },
  { key: 'on_notice', label: 'Tech Engineer 12, on notice', team: 'edge_cases', roles: [], employeeNumber: 'SYN-T112' },
  { key: 'pre_joiner', label: 'Tech Engineer 30, before their joining date', team: 'edge_cases', roles: [], employeeNumber: 'SYN-T130' },
  { key: 'exited', label: 'Tech Manager E, exited', team: 'edge_cases', roles: [], employeeNumber: 'SYN-T006' },
];

/**
 * The pilot's personas with nobody in the seed: they are a real, imported person named by PERSONA_EMAILS (staging only), or nobody.
 * Kept apart from PERSONAS, which the seed's tests check against the seeded people. `employeeNumber` only keeps the list's keys apart.
 */
export const MAPPED_PERSONAS: readonly SeedPersona[] = [
  { key: 'marketing_member', label: 'Marketing member', team: 'marketing', roles: [], employeeNumber: 'MAPPED-marketing_member', mappedOnly: true },
  { key: 'marketing_manager', label: 'Marketing manager', team: 'marketing', roles: [], employeeNumber: 'MAPPED-marketing_manager', mappedOnly: true },
];
