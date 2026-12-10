// WI-LL-09's capabilities (09 §3.1, §5's "Who"; contracts' registry): each rule on its own, the registry's order, and
// only gate G1a. The seed's personas are checked end to end in apps/pms-web/src/seed-personas.worker.test.ts.
import { describe, expect, it } from 'vitest';
import { CAPABILITIES, type Capability, navItemsFor } from '@pms/contracts/api';
import { capabilitiesFor, type CapabilityFacts } from './capabilities.ts';
import type { Principal, Role } from './types.ts';

const NONE: CapabilityFacts = {
  hasReports: false,
  isSkipLevel: false,
  isDepartmentHead: false,
  isDelegate: false,
  hasReviewees: false,
  hasGoalReviewees: false,
  inGoals: false,
  moveWaiting: false,
  hasCheckinWork: false,
};

function principal(roles: readonly Role[] = [], status: Principal['status'] = 'active'): Principal {
  return { personId: 'someone', status, roles: roles.map((role) => ({ role, scope: {}, validTo: null })), sessionIdHash: '0'.repeat(64), mode: 'normal' };
}
const caps = (f: Partial<CapabilityFacts>, roles: readonly Role[] = [], status: Principal['status'] = 'active') =>
  capabilitiesFor(principal(roles, status), { ...NONE, ...f });

describe('capabilitiesFor', () => {
  const WORKSPACE = ['home', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'people'];

  it('gives a person with no relationship and no role the workspace, and nothing more', () => {
    expect(caps({})).toEqual([]);
    expect(navItemsFor(caps({}))).toEqual(WORKSPACE);
    expect(caps({ inGoals: true })).toEqual(['me.goals']);
    expect(navItemsFor(caps({ inGoals: true }))).toEqual(WORKSPACE);
  });

  it('gives Tasks to someone with check-in work, and to a delegate unless on notice', () => {
    expect(caps({ hasCheckinWork: true })).toEqual(['tasks.checkins']);
    expect(navItemsFor(caps({ hasCheckinWork: true }))).toEqual([...WORKSPACE, 'tasks']);
    expect(caps({ hasCheckinWork: true }, [], 'on_notice')).toEqual(['tasks.checkins']); // their own check-in still needs them
    expect(caps({ isDelegate: true })).toContain('tasks.checkins');
    expect(caps({ isDelegate: true }, [], 'on_notice')).not.toContain('tasks.checkins');
  });

  it("gives the workspace's manager actions to anyone with a direct report, and its admin actions to HR admins only", () => {
    expect(caps({ hasReports: true })).toContain('workspace.manager');
    expect(caps({ hasReviewees: true, isSkipLevel: true, isDepartmentHead: true })).not.toContain('workspace.manager');
    expect(caps({}, ['hr_admin'])).toContain('workspace.admin');
    for (const role of ['hrbp', 'system_admin', 'programme_owner', 'leadership_viewer', 'hr_sponsor', 'tech_lead'] as const) {
      expect(caps({}, [role])).not.toContain('workspace.admin');
    }
  });

  it('shows Insights, between Reviews and People, to a manager and to an HR admin, and to nobody else', () => {
    const withInsights = [...WORKSPACE.slice(0, 6), 'insights', 'people'];
    expect(navItemsFor(caps({ hasReports: true }))).toEqual(['home', 'my_team', ...withInsights.slice(1)]);
    expect(navItemsFor(caps({}, ['hr_admin']))).toEqual(withInsights);
    expect(navItemsFor(caps({ hasReviewees: true, isSkipLevel: true, isDepartmentHead: true, hasCheckinWork: true }, ['hrbp', 'system_admin']))).not.toContain('insights');
  });

  it('shows My team, right after Home, to someone with a direct report only: not to an HR admin, a delegate or a reviewer as such', () => {
    expect(navItemsFor(caps({ hasReports: true })).slice(0, 2)).toEqual(['home', 'my_team']);
    expect(navItemsFor(caps({}, ['hr_admin']))).not.toContain('my_team');
    expect(navItemsFor(caps({ isDelegate: true, hasReviewees: true }))).not.toContain('my_team'); // team.my_team holds for them, and shows no item
    expect(caps({ isDelegate: true, hasReviewees: true })).toContain('team.my_team');
  });

  it("gives a manager their team's pages, and a receiving manager the changes page before any reports (D50)", () => {
    expect(caps({ hasReports: true })).toEqual(['team.my_team', 'team.changes', 'team.delegations', 'workspace.manager']);
    expect(caps({ moveWaiting: true })).toEqual(['team.changes']);
  });

  it("gives a delegate My team and their delegations, but not while they're on notice (H11)", () => {
    expect(caps({ isDelegate: true })).toEqual(['team.my_team', 'team.delegations', 'tasks.checkins']);
    expect(caps({ isDelegate: true }, [], 'on_notice')).toEqual([]);
  });

  it("gives an assigned reviewer My team, and their reviewees' goals in a goals cycle (SCR-06, D26)", () => {
    expect(caps({ hasReviewees: true })).toEqual(['team.my_team']);
    expect(caps({ hasReviewees: true, hasGoalReviewees: true })).toEqual(['team.my_team', 'team.goals']);
  });

  it('gives the skip-level and department head Oversight (SCR-12)', () => {
    expect(caps({ isSkipLevel: true })).toEqual(['oversight.completion']);
    expect(caps({ isDepartmentHead: true })).toEqual(['oversight.completion']);
  });

  it.each<[Role, Capability[]]>([
    [
      'hr_admin',
      [
        'oversight.completion',
        'admin.programmes',
        'admin.cycles',
        'admin.roster',
        'admin.data_quality',
        'admin.people',
        'admin.programme_settings',
        'admin.system',
        'admin.company_settings',
        'workspace.admin',
      ],
    ],
    ['hrbp', ['oversight.completion', 'admin.programmes', 'admin.cycles', 'admin.roster', 'admin.people']],
    ['programme_owner', ['oversight.completion', 'programme.cycles']],
    ['system_admin', ['admin.data_quality', 'admin.people', 'admin.system']],
    ['leadership_viewer', []], // its Oversight items are G4's
    ['hr_sponsor', []],
    ['tech_lead', []],
  ])('gives the %s role its screens', (role, expected) => {
    expect(caps({}, [role])).toEqual(expected);
  });

  it("sends each of gate G1a's capabilities once, in the registry's order, and nothing from a later gate", () => {
    const all: CapabilityFacts = Object.fromEntries(Object.keys(NONE).map((k) => [k, true])) as unknown as CapabilityFacts;
    const roles: Role[] = ['hr_admin', 'hrbp', 'programme_owner', 'system_admin', 'leadership_viewer', 'hr_sponsor', 'tech_lead'];
    const g1a = (Object.keys(CAPABILITIES) as Capability[]).filter((c) => CAPABILITIES[c].gate === 'G1a');
    expect(capabilitiesFor(principal(roles), all)).toEqual(g1a);
  });
});
