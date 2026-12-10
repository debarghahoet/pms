// Navigation by basis (09 §3.1; 12 CMP-65 RoleNav; UX-16). The navigation is the same for every team, and an item
// appears only if the person holds a basis that gives it content. What depends on relationships and assignments, not
// only on roles, the SPA can't work out: the server sends the person's capabilities in the session (API-005), worked
// out by the policy engine (WI-LL-09). A capability names a navigation item (the item shows when the person holds
// it), something a screen may offer, or both: `workspace.admin` and `workspace.manager` are the admin and manager
// actions on every workspace screen, and either one shows Insights. The API still decides every request; a
// capability only saves the person a dead end.
//
// The workspace is the navigation: Home, Goals, Targets, 1:1s, Feedback, Reviews and People for everyone signed in,
// My team (right after Home) for managers, Insights (between Reviews and People) for managers and admins, then Tasks for
// someone with check-in work. The
// earlier design's sections (Me, Team, Ratings, Oversight, Programme, Admin) have no screen in this build, so they
// are not navigation items; their capabilities are kept, with no item, because the session still sends them and
// their screens' lanes read them.
import { z } from 'zod';

/** RoleNav's items, in their fixed order (WCAG 3.2.3). */
export const NAV_ITEMS = ['home', 'my_team', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'insights', 'people', 'tasks'] as const;
export type NavItem = (typeof NAV_ITEMS)[number];
/**
 * Shown to everyone signed in, so no capability gates them. My team needs `workspace.manager`, Insights needs
 * `workspace.manager` or `workspace.admin`, and Tasks needs `tasks.checkins`.
 */
export const NAV_ITEMS_FOR_EVERYONE: readonly NavItem[] = ['home', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'people'];

/** The build gate of the screen (12 §2, "Build gate (08)"). */
export type CapabilityGate = 'G1a' | 'G1b' | 'G2' | 'G3' | 'G4';

export interface CapabilitySpec {
  /** The navigation items the capability shows (one, or several), or null when it shows none. */
  readonly nav: NavItem | readonly NavItem[] | null;
  /** 09's screen, or null for a screen 09 hasn't numbered. */
  readonly screen: `SCR-${number}` | null;
  readonly gate: CapabilityGate;
  readonly cite: string;
}

export const CAPABILITIES = {
  'me.scorecard': { nav: null, screen: 'SCR-28', gate: 'G3', cite: "09 §3.2: Me's Scorecard tab, pod members only" },
  'me.goals': { nav: null, screen: null, gate: 'G1a', cite: '08 §A4.9, §A5 WI-LL-52; D26: goals on My performance; first invitation (T-050)' },
  'team.my_team': { nav: null, screen: 'SCR-06', gate: 'G1a', cite: '09 §3.1' },
  'team.changes': { nav: null, screen: 'SCR-06', gate: 'G1a', cite: '08 §A4.9, §A3; D10; D50: also a receiving manager with a move waiting, before any reports' },
  'team.goals': { nav: null, screen: null, gate: 'G1a', cite: "08 §A4.9, §A5 WI-LL-52; D26: reviewees' goals; first invitation (T-050)" },
  'team.delegations': { nav: null, screen: 'SCR-10', gate: 'G1a', cite: '09 §3.1' },
  'team.handoffs': { nav: null, screen: 'SCR-11', gate: 'G1b', cite: '09 §3.1' },
  'team.pod_weeks': { nav: null, screen: 'SCR-27', gate: 'G3', cite: '09 §3.1' },
  'ratings.reviewer': { nav: null, screen: 'SCR-31', gate: 'G2', cite: '09 §3.1: only while a rating window is open' },
  'ratings.department_review': { nav: null, screen: 'SCR-33', gate: 'G4', cite: '09 §3.1: only while a review is open' },
  'oversight.completion': { nav: null, screen: 'SCR-12', gate: 'G1a', cite: '09 §3.1' },
  'oversight.readiness': { nav: null, screen: 'SCR-31', gate: 'G2', cite: "09 §3.1: SCR-31's HR view" },
  'oversight.distribution': { nav: null, screen: 'SCR-37', gate: 'G4', cite: '09 §3.1' },
  'oversight.talent': { nav: null, screen: 'SCR-39', gate: 'G4', cite: '09 §3.1' },
  'programme.cycles': { nav: null, screen: 'SCR-14', gate: 'G1a', cite: "08 §A4.9; D25: window dates in the programme owner's own programme" },
  'programme.kpi_actuals': { nav: null, screen: 'SCR-26', gate: 'G3', cite: '09 §3.1; D10: pod managers enter actuals' },
  'programme.parameters': { nav: null, screen: 'SCR-29', gate: 'G3', cite: "09 §3.1; D25: managers set their reports' targets" },
  'programme.exports': { nav: null, screen: 'SCR-30', gate: 'G3', cite: '09 §3.1' },
  'admin.programmes': { nav: null, screen: 'SCR-13', gate: 'G1a', cite: '09 §3.1' },
  'admin.cycles': { nav: null, screen: 'SCR-14', gate: 'G1a', cite: '09 §3.1' },
  'admin.roster': { nav: null, screen: 'SCR-15', gate: 'G1a', cite: '09 §3.1' },
  'admin.data_quality': { nav: null, screen: 'SCR-16', gate: 'G1a', cite: '09 §3.1; 08 §A4.9, D10, D100: with the people load, an action on SCR-16' },
  'admin.cases': { nav: null, screen: 'SCR-17', gate: 'G1b', cite: '09 §3.1' },
  'admin.people': { nav: null, screen: 'SCR-19', gate: 'G1a', cite: '09 §3.1' },
  'admin.programme_settings': { nav: null, screen: 'SCR-20', gate: 'G1a', cite: '09 §3.1' },
  'admin.audit': { nav: null, screen: 'SCR-21', gate: 'G1b', cite: '09 §3.1' },
  'admin.system': { nav: null, screen: 'SCR-22', gate: 'G1a', cite: '09 §3.1' },
  'admin.company_settings': { nav: null, screen: null, gate: 'G1a', cite: '08 §A5 WI-LL-51, 13 §5; first invitation (T-050)' },
  // The workspace (docs/dev/workspace.md). New capabilities go at the end: the session sends them in this order.
  'tasks.checkins': { nav: 'tasks', screen: 'SCR-02', gate: 'G1a', cite: 'My tasks, for someone with check-in work: a check-in to hold, run for someone or acknowledge' },
  'workspace.admin': { nav: 'insights', screen: null, gate: 'G1a', cite: 'Admin actions on workspace screens, and Insights: the hr_admin role' },
  // `team.my_team` stays without an item: its rule also holds for delegates and reviewees, and My team is for someone with a report.
  'workspace.manager': { nav: ['my_team', 'insights'], screen: null, gate: 'G1a', cite: 'Manager actions on workspace screens, My team and Insights: at least one direct report today' },
} as const satisfies Record<string, CapabilitySpec>;

export type Capability = keyof typeof CAPABILITIES;
export const Capability = z.enum(Object.keys(CAPABILITIES) as [Capability, ...Capability[]]);

/** The nav items to show, in their fixed order, for a set of capabilities. */
export function navItemsFor(capabilities: readonly Capability[]): NavItem[] {
  const held = new Set<NavItem>(NAV_ITEMS_FOR_EVERYONE);
  for (const c of capabilities) {
    const { nav }: CapabilitySpec = CAPABILITIES[c];
    if (nav === null) continue;
    for (const item of typeof nav === 'string' ? [nav] : nav) held.add(item);
  }
  return NAV_ITEMS.filter((item) => held.has(item));
}
