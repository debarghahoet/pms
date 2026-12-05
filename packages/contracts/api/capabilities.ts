// Navigation by basis (09 §3.1; 12 CMP-65 RoleNav; UX-16). The navigation is the same for every team, and an item
// appears only if the person holds a basis that gives it content. Team, Ratings and Oversight depend on
// relationships and open windows, not only on roles, so the SPA can't work them out: the server sends the person's
// capabilities in the session (API-005), worked out by the policy engine (WI-LL-09). The registry names navigation
// destinations only: the SPA shows a nav item, or a link in a section's local list, when the person holds its
// capability. Screens reached from tasks and links (records, person history, approvals, rating forms and others,
// such as SCR-04, 05, 07, 18 and 32) have no key; there the API's answer decides, and a 404 shows the same "Page
// not found" as a bad link (UX-16). Who holds each capability is the policy engine's, from 06 §12 and each screen's
// "Who" in 09 §5; this registry only names them.
import { z } from 'zod';

/** RoleNav's items, in their fixed order (09 §3.1, WCAG 3.2.3). Help sits apart, top right, for everyone. */
export const NAV_ITEMS = ['tasks', 'me', 'team', 'ratings', 'oversight', 'programme', 'admin'] as const;
export type NavItem = (typeof NAV_ITEMS)[number];
/** Shown to everyone signed in, so no capability gates them (09 §3.1). */
export const NAV_ITEMS_FOR_EVERYONE: readonly NavItem[] = ['tasks', 'me'];

/** The build gate of the screen (12 §2, "Build gate (08)"). */
export type CapabilityGate = 'G1a' | 'G1b' | 'G2' | 'G3' | 'G4';

export interface CapabilitySpec {
  readonly nav: NavItem;
  /** 09's screen, or null for a screen 09 hasn't numbered yet. */
  readonly screen: `SCR-${number}` | null;
  readonly gate: CapabilityGate;
  readonly cite: string;
}

export const CAPABILITIES = {
  'me.scorecard': { nav: 'me', screen: 'SCR-28', gate: 'G3', cite: "09 §3.2: Me's Scorecard tab, pod members only" },
  'me.goals': { nav: 'me', screen: null, gate: 'G1a', cite: '08 §A4.9, §A5 WI-LL-52; D26: goals on My performance; first invitation (T-050)' },
  'team.my_team': { nav: 'team', screen: 'SCR-06', gate: 'G1a', cite: '09 §3.1' },
  'team.changes': { nav: 'team', screen: 'SCR-06', gate: 'G1a', cite: '08 §A4.9, §A3; D10; D50: also a receiving manager with a move waiting, before any reports' },
  'team.goals': { nav: 'team', screen: null, gate: 'G1a', cite: "08 §A4.9, §A5 WI-LL-52; D26: reviewees' goals; first invitation (T-050)" },
  'team.delegations': { nav: 'team', screen: 'SCR-10', gate: 'G1a', cite: '09 §3.1' },
  'team.handoffs': { nav: 'team', screen: 'SCR-11', gate: 'G1b', cite: '09 §3.1' },
  'team.pod_weeks': { nav: 'team', screen: 'SCR-27', gate: 'G3', cite: '09 §3.1' },
  'ratings.reviewer': { nav: 'ratings', screen: 'SCR-31', gate: 'G2', cite: '09 §3.1: only while a rating window is open' },
  'ratings.department_review': { nav: 'ratings', screen: 'SCR-33', gate: 'G4', cite: '09 §3.1: only while a review is open' },
  'oversight.completion': { nav: 'oversight', screen: 'SCR-12', gate: 'G1a', cite: '09 §3.1' },
  'oversight.readiness': { nav: 'oversight', screen: 'SCR-31', gate: 'G2', cite: "09 §3.1: SCR-31's HR view" },
  'oversight.distribution': { nav: 'oversight', screen: 'SCR-37', gate: 'G4', cite: '09 §3.1' },
  'oversight.talent': { nav: 'oversight', screen: 'SCR-39', gate: 'G4', cite: '09 §3.1' },
  'programme.cycles': { nav: 'programme', screen: 'SCR-14', gate: 'G1a', cite: "08 §A4.9; D25: window dates in the programme owner's own programme" },
  'programme.kpi_actuals': { nav: 'programme', screen: 'SCR-26', gate: 'G3', cite: '09 §3.1; D10: pod managers enter actuals' },
  'programme.parameters': { nav: 'programme', screen: 'SCR-29', gate: 'G3', cite: "09 §3.1; D25: managers set their reports' targets" },
  'programme.exports': { nav: 'programme', screen: 'SCR-30', gate: 'G3', cite: '09 §3.1' },
  'admin.programmes': { nav: 'admin', screen: 'SCR-13', gate: 'G1a', cite: '09 §3.1' },
  'admin.cycles': { nav: 'admin', screen: 'SCR-14', gate: 'G1a', cite: '09 §3.1' },
  'admin.roster': { nav: 'admin', screen: 'SCR-15', gate: 'G1a', cite: '09 §3.1' },
  'admin.data_quality': { nav: 'admin', screen: 'SCR-16', gate: 'G1a', cite: '09 §3.1; 08 §A4.9, D10, D100: with the people load, an action on SCR-16' },
  'admin.cases': { nav: 'admin', screen: 'SCR-17', gate: 'G1b', cite: '09 §3.1' },
  'admin.people': { nav: 'admin', screen: 'SCR-19', gate: 'G1a', cite: '09 §3.1' },
  'admin.programme_settings': { nav: 'admin', screen: 'SCR-20', gate: 'G1a', cite: '09 §3.1' },
  'admin.audit': { nav: 'admin', screen: 'SCR-21', gate: 'G1b', cite: '09 §3.1' },
  'admin.system': { nav: 'admin', screen: 'SCR-22', gate: 'G1a', cite: '09 §3.1' },
  'admin.company_settings': { nav: 'admin', screen: null, gate: 'G1a', cite: '08 §A5 WI-LL-51, 13 §5; first invitation (T-050)' },
} as const satisfies Record<string, CapabilitySpec>;

export type Capability = keyof typeof CAPABILITIES;
export const Capability = z.enum(Object.keys(CAPABILITIES) as [Capability, ...Capability[]]);

/** The nav items to show, in order, for a set of capabilities (09 §3.1). */
export function navItemsFor(capabilities: readonly Capability[]): NavItem[] {
  const held = new Set<NavItem>(NAV_ITEMS_FOR_EVERYONE);
  for (const c of capabilities) held.add(CAPABILITIES[c].nav);
  return NAV_ITEMS.filter((item) => held.has(item));
}
