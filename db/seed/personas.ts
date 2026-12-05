// The personas staging's persona sign-in offers (08 §A2 "Personas", §A4.1a; WI-LL-55). Each one signs in as the
// seeded person with its employee number; the route never takes a person id. Role labels only, no names (§13.3).
// This file imports nothing, so a Worker can bundle it: API-163 lists `{ key, label, team, roles }` from it, and
// API-164 finds the person by `employeeNumber`. db/seed's tests check every persona against the seed.

/** The reserved domain every seeded work email uses (RFC 2606's `.example`; 08 §13.3: no real email domain). */
export const SEED_EMAIL_DOMAIN = 'synthetic.example';

/** The seeded person's department. */
export type PersonaTeam = 'tech' | 'product' | 'marketing' | 'people' | 'leadership';

/**
 * What the persona can do: a granted role (`role_grant.role`, 08 §3) or a relationship the seed gives the person.
 * `manager`: people report to them. `pod_manager`: a Marketing pod's manager, who enters the weekly actuals (D10).
 * `department_head`: the head of their department (`org_unit_head`).
 */
export type PersonaRole =
  | 'employee'
  | 'manager'
  | 'pod_manager'
  | 'department_head'
  | 'hr_admin'
  | 'hrbp'
  | 'hr_sponsor'
  | 'system_admin'
  | 'leadership_viewer'
  | 'programme_owner'
  | 'tech_lead';

export interface Persona {
  readonly key: string;
  readonly label: string;
  readonly team: PersonaTeam;
  readonly roles: readonly PersonaRole[];
  /** `person.employee_number` of the seeded person the persona signs in as. */
  readonly employeeNumber: string;
}

/** §A4.1a's table, in its order: at least these, covering every role in all three teams' loops. */
export const PERSONAS: readonly Persona[] = [
  // Tech: monthly check-ins
  { key: 'tech-engineer', label: 'Tech engineer', team: 'tech', roles: ['employee'], employeeNumber: 'SYN-T107' },
  { key: 'tech-manager', label: "Tech engineer's manager", team: 'tech', roles: ['manager'], employeeNumber: 'SYN-T002' },
  {
    key: 'tech-head',
    label: 'Tech department head',
    team: 'tech',
    roles: ['department_head', 'manager', 'programme_owner', 'tech_lead'],
    employeeNumber: 'SYN-T001',
  },
  // Product: quarterly goals and 1:1s (D26)
  { key: 'product-member', label: 'Product team member', team: 'product', roles: ['employee'], employeeNumber: 'SYN-P101' },
  { key: 'product-reviewer', label: "Product member's reviewer", team: 'product', roles: ['manager'], employeeNumber: 'SYN-P002' },
  {
    key: 'product-head',
    label: 'Product department head',
    team: 'product',
    roles: ['department_head', 'manager', 'programme_owner'],
    employeeNumber: 'SYN-P001',
  },
  // Marketing: weekly scorecards entered by pod managers (D10); check-ins (D9)
  { key: 'pod-member', label: 'Pod member', team: 'marketing', roles: ['employee'], employeeNumber: 'SYN-M101' },
  { key: 'pod-manager', label: 'Pod manager', team: 'marketing', roles: ['manager', 'pod_manager'], employeeNumber: 'SYN-M002' },
  {
    key: 'marketing-head',
    label: 'Marketing department head',
    team: 'marketing',
    roles: ['department_head', 'manager', 'programme_owner'],
    employeeNumber: 'SYN-M001',
  },
  {
    key: 'marketing-checkin-member',
    label: 'Marketing check-in member',
    team: 'marketing',
    roles: ['employee'],
    employeeNumber: 'SYN-M161',
  },
  {
    key: 'marketing-checkin-manager',
    label: "Marketing check-in member's manager",
    team: 'marketing',
    roles: ['manager'],
    employeeNumber: 'SYN-M005',
  },
  // HR and administration: Company settings, the people load and its approval, the team-change feed (D5, D10, D50)
  { key: 'hr-admin-a', label: 'HR admin A', team: 'people', roles: ['hr_admin', 'programme_owner'], employeeNumber: 'SYN-H002' },
  { key: 'hr-admin-b', label: 'HR admin B', team: 'people', roles: ['hr_admin'], employeeNumber: 'SYN-H003' },
  { key: 'hrbp', label: 'HR business partner', team: 'people', roles: ['hrbp'], employeeNumber: 'SYN-H004' },
  {
    key: 'hr-sponsor',
    label: 'HR sponsor',
    team: 'people',
    roles: ['hr_sponsor', 'department_head', 'manager'],
    employeeNumber: 'SYN-H001',
  },
  { key: 'system-admin', label: 'System admin', team: 'tech', roles: ['system_admin'], employeeNumber: 'SYN-T007' },
  {
    key: 'leadership-viewer',
    label: 'Leadership viewer',
    team: 'leadership',
    roles: ['leadership_viewer', 'department_head', 'manager'],
    employeeNumber: 'SYN-L001',
  },
  // Edge cases: acceptance (D50); AZ-19; the outcome pages
  { key: 'receiving-manager', label: 'Manager with a move to accept', team: 'tech', roles: ['manager'], employeeNumber: 'SYN-T003' },
  { key: 'on-notice', label: 'Person on notice', team: 'tech', roles: ['employee'], employeeNumber: 'SYN-T112' },
  { key: 'pre-joiner', label: 'Joiner before their joining date', team: 'tech', roles: ['employee'], employeeNumber: 'SYN-T130' },
  { key: 'exited', label: 'Exited person', team: 'tech', roles: ['employee'], employeeNumber: 'SYN-T006' },
];
