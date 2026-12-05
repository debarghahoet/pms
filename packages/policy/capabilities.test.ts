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
};

function principal(roles: readonly Role[] = [], status: Principal['status'] = 'active'): Principal {
  return { personId: 'someone', status, roles: roles.map((role) => ({ role, scope: {}, validTo: null })), sessionIdHash: '0'.repeat(64), mode: 'normal' };
}
const caps = (f: Partial<CapabilityFacts>, roles: readonly Role[] = [], status: Principal['status'] = 'active') =>
  capabilitiesFor(principal(roles, status), { ...NONE, ...f });

describe('capabilitiesFor', () => {
  it('gives a person with no relationship and no role only Tasks and Me', () => {
    expect(caps({})).toEqual([]);
    expect(navItemsFor(caps({}))).toEqual(['tasks', 'me']);
    expect(caps({ inGoals: true })).toEqual(['me.goals']);
  });

  it("gives a manager their team's pages, and a receiving manager the changes page before any reports (D50)", () => {
    expect(caps({ hasReports: true })).toEqual(['team.my_team', 'team.changes', 'team.delegations']);
    expect(caps({ moveWaiting: true })).toEqual(['team.changes']);
    expect(navItemsFor(caps({ moveWaiting: true }))).toEqual(['tasks', 'me', 'team']);
  });

  it("gives a delegate My team and their delegations, but not while they're on notice (H11)", () => {
    expect(caps({ isDelegate: true })).toEqual(['team.my_team', 'team.delegations']);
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
