// WI-LL-55 against AG-02's seed (08 §A2 "Personas", §A4.1a): the deployed build's directory is the seed's list, and
// each persona signs in as the seeded person with its employee number, or sees the outcome its edge case is for; its
// session carries WI-LL-09's capabilities. The seed and its people are synthetic; the access code is made at run time.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, type Capability, type NavItem, navItemsFor, PersonaList, PersonaRefusal, Session } from '@pms/contracts/api';
import { PERSONAS } from '../../../db/seed/personas.ts';
import { seedTestDatabase } from '../../../db/seed/testkit.ts';
import { createApp } from './app';
import { cookieOf, randomSecret, spa, testEnv } from './test-fixtures';

const code = randomSecret();
const e = testEnv(env.DB, { ENVIRONMENT: 'staging', PERSONA_ACCESS_CODE: code });
/** No deps given: `defaultDeps()`, as src/index.ts deploys it. */
const app = createApp(e);

beforeAll(async () => {
  await seedTestDatabase(env.DB);
});

/** The edge cases that exist to show an outcome page. Every other persona signs in, on_notice too (AZ-11: until the exit date). */
const REFUSED: Readonly<Record<string, 'pre_joining' | 'no_access'>> = { pre_joiner: 'pre_joining', exited: 'no_access' };

const MANAGES = ['team.my_team', 'team.changes', 'team.delegations'] as const;
const HR_ADMIN = ['admin.programmes', 'admin.cycles', 'admin.roster', 'admin.data_quality', 'admin.people', 'admin.programme_settings', 'admin.system', 'admin.company_settings'] as const;
/** The workspace's three, which the registry lists last: Tasks for check-in work, then admin and manager actions. */
const TASKS = 'tasks.checkins';
const ADMIN = 'workspace.admin';
const MANAGER = 'workspace.manager';
/**
 * Each persona's G1a capabilities in the registry's order, from 09 §5's "Who" over the seed's lines, units, roles and
 * cycles: a manager's team pages; a head's or skip-level's oversight; the programme owner's cycles; HR's admin pages;
 * then Tasks for whoever holds, or is the subject of, a check-in in an open cycle, and the workspace's admin and
 * manager actions.
 */
const CAPABILITIES_OF: Readonly<Record<string, readonly Capability[]>> = {
  tech_engineer: ['me.goals', TASKS],
  tech_manager: ['me.goals', 'team.my_team', 'team.changes', 'team.goals', 'team.delegations', TASKS, MANAGER],
  tech_head: ['me.goals', 'team.my_team', 'team.changes', 'team.goals', 'team.delegations', 'oversight.completion', 'programme.cycles', TASKS, MANAGER],
  product_member: ['me.goals'], // Product has a quarterly review and no check-ins, so no Tasks
  product_reviewer: ['me.goals', 'team.my_team', 'team.changes', 'team.goals', 'team.delegations', MANAGER],
  product_head: ['me.goals', 'team.my_team', 'team.changes', 'team.goals', 'team.delegations', 'oversight.completion', 'programme.cycles', MANAGER],
  pod_member: [],
  pod_manager: [...MANAGES, MANAGER],
  marketing_head: [...MANAGES, 'oversight.completion', 'programme.cycles', TASKS, MANAGER], // holds their reports' monthly check-ins
  marketing_checkin_member: [TASKS],
  marketing_checkin_manager: [...MANAGES, TASKS, MANAGER],
  hr_admin_a: ['oversight.completion', 'programme.cycles', ...HR_ADMIN, ADMIN],
  hr_admin_b: ['oversight.completion', ...HR_ADMIN, ADMIN],
  hrbp: ['oversight.completion', 'admin.programmes', 'admin.cycles', 'admin.roster', 'admin.people'],
  hr_sponsor: [...MANAGES, 'oversight.completion', MANAGER],
  system_admin: ['me.goals', 'admin.data_quality', 'admin.people', 'admin.system', TASKS],
  leadership_viewer: ['team.my_team', 'team.changes', 'team.goals', 'team.delegations', 'oversight.completion', TASKS, MANAGER],
  receiving_manager: ['me.goals', 'team.my_team', 'team.changes', 'team.goals', 'team.delegations', TASKS, MANAGER],
  on_notice: ['me.goals', TASKS],
};
/**
 * What RoleNav shows each of them (contracts' navItemsFor): the workspace for everyone; My team, right after Home, for
 * whoever has a direct report in the seed's lines; Insights, between Reviews and People, for them and for hr_admin; and
 * Tasks, last, for these.
 */
const WORKSPACE: readonly NavItem[] = ['home', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'people'];
const HAS_REPORTS: ReadonlySet<string> = new Set([
  // someone reports to them
  'tech_manager',
  'tech_head',
  'product_reviewer',
  'product_head',
  'pod_manager',
  'marketing_head',
  'marketing_checkin_manager',
  'hr_sponsor',
  'leadership_viewer',
  'receiving_manager',
]);
const HAS_INSIGHTS: ReadonlySet<string> = new Set([...HAS_REPORTS, 'hr_admin_a', 'hr_admin_b']); // and the HR admins
const HAS_TASKS: ReadonlySet<string> = new Set([
  'tech_engineer',
  'tech_manager',
  'tech_head',
  'marketing_head',
  'marketing_checkin_member',
  'marketing_checkin_manager',
  'system_admin',
  'leadership_viewer',
  'receiving_manager',
  'on_notice',
]);
const navOf = (key: string): readonly NavItem[] => [
  'home',
  ...(HAS_REPORTS.has(key) ? (['my_team'] as const) : []),
  ...WORKSPACE.slice(1, 6),
  ...(HAS_INSIGHTS.has(key) ? (['insights'] as const) : []),
  'people',
  ...(HAS_TASKS.has(key) ? (['tasks'] as const) : []),
];

function signIn(key: string) {
  const init = {
    method: 'POST',
    headers: { ...spa(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, accessCode: code, mode: 'login' }),
  };
  return app.request('https://pms.test/auth/persona', init, e);
}

describe("the seed's personas", () => {
  it("lists each one in the seed's order, without its employee number", async () => {
    const body = PersonaList.parse(await (await app.request('https://pms.test/auth/personas', { headers: spa() }, e)).json());
    expect(body.items).toEqual(PERSONAS.map(({ key, label, team, roles }) => ({ key, label, team, roles })));
    expect(JSON.stringify(body)).not.toContain('SYN-');
  });

  it.each(PERSONAS.map((p) => [p.key, p] as const))('%s signs in as its seeded person, or sees its outcome', async (key, persona) => {
    const res = await signIn(key);
    const refusal = REFUSED[key];
    if (refusal !== undefined) {
      expect(res.status).toBe(403);
      expect(PersonaRefusal.parse(ApiErrorBody.parse(await res.json()).error.details)).toEqual({ outcome: refusal });
      return;
    }
    expect(res.status).toBe(204);
    const person = await env.DB.prepare('SELECT id FROM person WHERE employee_number = ?1').bind(persona.employeeNumber).first<{ id: string }>();
    const session = Session.parse(await (await app.request('https://pms.test/api/v1/session', { headers: spa(cookieOf(res)) }, e)).json());
    expect(session.via).toBe('persona');
    expect(session.person.id).toBe(person?.id);
    // The picker's roles are the person's granted roles; HR admins and System admins get 15 minutes idle (AZ-14).
    expect(session.roles.map((r) => r.role).sort()).toEqual([...persona.roles].sort());
    const privileged = persona.roles.some((r) => r === 'hr_admin' || r === 'system_admin');
    expect(session.idleLimitSeconds).toBe(privileged ? 900 : 1800);
    // WI-LL-09: the policy's capabilities, so RoleNav shows each persona its own items
    expect(session.capabilities).toEqual(CAPABILITIES_OF[key]);
    expect(navItemsFor(session.capabilities)).toEqual(navOf(key));
  });
});
