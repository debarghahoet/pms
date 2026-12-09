// The tours: who gets which, and what each step points at. A step points at an element by a CSS selector:
//   - a screen's landmarks, marked `data-tour="<area>.primary"` (its main action), `<area>.views` (its tabs or
//     toolbar) and `<area>.list` (its main list, board or grid), and the few others named in the report;
//   - a link in the main navigation, found by its href.
// A step lists its selectors in order of preference. The kit's Tour looks only for the first for the first moments, so
// a page still arriving is not pointed at its fallback, and after that takes the first it can find on screen: so
// a landmark a screen does not mark, or a navigation that has folded into the "Menu" button on a narrow screen, still
// leaves the step something to point at. A step with a route goes there first and waits for its target.
import type { Capability } from '@pms/contracts/api';
import type { TourStep } from '@pms/ui';
import { TOUR } from './copy.ts';

export const TOUR_IDS = ['everyone', 'manager', 'admin'] as const;
export type TourId = (typeof TOUR_IDS)[number];

/** One step of a tour: the kit's step, and the page it belongs on. */
export interface HostStep extends TourStep {
  /** The base path of an area (`/goals`). The host goes there first, unless the person is already on it. */
  route?: string;
}

export interface TourDef {
  readonly id: TourId;
  /** The preference key that remembers it (WS_PREF_KEYS). */
  readonly prefKey: `tour.${TourId}`;
  /**
   * Raise it when the tour changes enough to offer it again. A person whose record is for an older version is
   * offered it again (once).
   */
  readonly version: number;
  /** The capability that earns it: none for everyone. */
  readonly capability: Capability | null;
  readonly steps: readonly HostStep[];
}

/** A landmark a screen marks for the tour. */
export const mark = (name: string): string => `[data-tour="${name}"]`;
/** A link in the main navigation, by where it goes. */
export const navLink = (href: string): string => `nav[aria-label="Main"] a[href="${href}"]`;
/** What holds the navigation below 1024 px: the top bar's "Menu" button, marked by the shell (the sidebar is not in the page there). */
export const NAV_MENU_BUTTON = mark('shell.menu');
/** The person menu's button: the sidebar's person block, or the top bar's avatar below 1024 px; the shell marks whichever is in the page. */
export const PERSON_MENU_BUTTON = [mark('shell.person')] as const;

/** The sidebar's "Admin" item: People, Departments, Review cycles, Calibration and the Grade scale are links under it, so it stands for them while they are folded away. */
export const NAV_ADMIN = mark('shell.admin');

/** An area's landmark(s), then its link in the navigation, then the "Menu" button that holds it on a narrow screen. */
const at = (area: string, base: string, ...landmarks: readonly string[]): readonly string[] => [
  ...landmarks.map((landmark) => mark(`${area}.${landmark}`)),
  navLink(base),
  NAV_MENU_BUTTON,
];

/** An admin step's: as `at`, and the sidebar's "Admin" item before the "Menu" button, for when the link is folded under it. */
const atAdmin = (area: string, base: string, ...landmarks: readonly string[]): readonly string[] => [
  ...landmarks.map((landmark) => mark(`${area}.${landmark}`)),
  navLink(base),
  NAV_ADMIN,
  NAV_MENU_BUTTON,
];

const everyone: readonly HostStep[] = [
  { id: 'home', route: '/home', target: [mark('home.list'), 'main h1'], ...TOUR.everyone.home },
  { id: 'goals', route: '/goals', target: at('goals', '/goals', 'primary'), ...TOUR.everyone.goals },
  { id: 'targets', route: '/targets', target: at('targets', '/targets', 'primary'), ...TOUR.everyone.targets },
  { id: 'one-on-ones', route: '/one-on-ones', target: at('one-on-ones', '/one-on-ones', 'primary'), ...TOUR.everyone.oneOnOnes },
  { id: 'feedback', route: '/feedback', target: at('feedback', '/feedback', 'primary'), ...TOUR.everyone.feedback },
  { id: 'reviews', route: '/reviews', target: at('reviews', '/reviews', 'primary', 'list'), ...TOUR.everyone.reviews },
  { id: 'again', target: PERSON_MENU_BUTTON, ...TOUR.everyone.again },
];

const manager: readonly HostStep[] = [
  { id: 'team-views', route: '/goals', target: at('goals', '/goals', 'views'), ...TOUR.manager.teamViews },
  { id: 'approvals', route: '/goals', target: at('goals', '/goals', 'list'), ...TOUR.manager.approvals },
  { id: 'team-targets', route: '/targets', target: at('targets', '/targets', 'primary'), ...TOUR.manager.teamTargets },
  { id: 'team-reviews', route: '/reviews', target: at('reviews', '/reviews', 'views', 'list'), ...TOUR.manager.teamReviews },
  { id: 'insights', route: '/insights', target: at('insights', '/insights', 'views', 'list'), ...TOUR.manager.insights },
];

/**
 * The admins' tour is ONE tour with one offer, whatever else an admin is: the essentials of the others in seven steps (the most a tour runs
 * to, docs/design/dashboard-ux-analysis.md rule 31), not three offers one after another. Their home page first, the admin steps in the
 * order an admin meets them (people, departments, a review cycle, calibration, viewing as someone), and where to find the tour again.
 * An admin who also has reports can take the managers' tour from the person menu; it is not offered on top of this one.
 */
const admin: readonly HostStep[] = [
  everyone[0]!, // home
  { id: 'add-person', route: '/people', target: atAdmin('people', '/people', 'primary'), ...TOUR.admin.addPerson },
  { id: 'departments', route: '/people', target: atAdmin('people', '/people', 'views', 'list'), ...TOUR.admin.departments },
  { id: 'cycle', route: '/reviews?tab=cycles', target: atAdmin('reviews', '/reviews', 'primary'), ...TOUR.admin.cycle },
  // Calibration and the grade scale are tabs of Reviews: the step opens the tab and points at what it lists.
  { id: 'calibration', route: '/reviews?tab=calibration', target: atAdmin('reviews', '/reviews', 'views', 'list'), ...TOUR.admin.calibration },
  { id: 'view-as', route: '/people?view=admin', target: atAdmin('people', '/people', 'viewas', 'views', 'list'), ...TOUR.admin.viewAs },
  everyone[6]!, // again
];

/** The first for everyone, the managers', and the admins' one tour (version 2: it was three separate ones before). */
export const TOURS: Readonly<Record<TourId, TourDef>> = {
  everyone: { id: 'everyone', prefKey: 'tour.everyone', version: 1, capability: null, steps: everyone },
  manager: { id: 'manager', prefKey: 'tour.manager', version: 1, capability: 'workspace.manager', steps: manager },
  admin: { id: 'admin', prefKey: 'tour.admin', version: 2, capability: 'workspace.admin', steps: admin },
};

/**
 * The tours a person may take from the person menu, in order. An admin's first tour is the combined one; the employee tour stays
 * available to them on request (Home's getting-started list offers it on its everyone tab), and the managers' tour when they have reports.
 * Everyone else: the first tour, then the managers' for a manager.
 */
export function toursFor(capabilities: readonly Capability[]): readonly TourDef[] {
  const manager = capabilities.includes('workspace.manager') ? [TOURS.manager] : [];
  return capabilities.includes('workspace.admin') ? [TOURS.admin, TOURS.everyone, ...manager] : [TOURS.everyone, ...manager];
}

/**
 * The tours offered on their own, in the order they are offered, each once: an employee's tour; a manager's two, one after the other; and for
 * an admin the ONE combined tour, never several offers.
 */
export function offeredFor(capabilities: readonly Capability[]): readonly TourDef[] {
  return capabilities.includes('workspace.admin') ? [TOURS.admin] : toursFor(capabilities);
}
