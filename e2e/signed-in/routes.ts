// Every signed-in screen, with the synthetic personas (db/seed) that can see it. Accessibility runs them all; the
// layout-shift gate runs the `shift` ones (the first screen of each area and its distinct layouts).
import { seedId } from '../../db/seed/ids.ts';

export type Persona = 'tech_engineer' | 'tech_manager' | 'hr_admin_a' | 'tech_head';

const E: Persona = 'tech_engineer';
const M: Persona = 'tech_manager';
const A: Persona = 'hr_admin_a';
const H: Persona = 'tech_head';

export interface Screen {
  readonly name: string;
  readonly path: string;
  readonly personas: readonly Persona[];
  /** Also under the layout-shift gate (slow profile). */
  readonly shift: boolean;
}

/** A report of Tech Manager A (the `tech_manager` persona), by the seed's deterministic id: the person My team opens. */
const REPORT = seedId('person', 'tech.engineer.07');

const s = (name: string, path: string, personas: readonly Persona[], shift = false): Screen => ({ name, path, personas, shift });

export const SCREENS: readonly Screen[] = [
  s('home', '/home', [E, M, A], true),
  s('team', '/team', [M, A], true), // the admin has no reports: the empty state
  s('team-person-drawer', `/team?person=${REPORT}`, [M]),
  s('team-person', `/team/${REPORT}`, [M, A], true),
  s('goals-mine', '/goals', [E, M, A], true),
  s('goals-drafts', '/goals?view=drafts', [M]),
  s('goals-team', '/goals?view=team', [M], true),
  s('goals-department', '/goals?view=department', [H]),
  s('goals-company', '/goals?view=company', [E]),
  s('goals-alignment', '/goals?view=alignment', [A]),
  s('targets-mine', '/targets', [E, M], true),
  s('targets-team', '/targets?view=team', [M, A], true),
  s('reviews-mine', '/reviews', [E]),
  s('reviews-team', '/reviews?tab=team', [M], true),
  s('reviews-cycles', '/reviews?tab=cycles', [A]),
  s('reviews-calibration', '/reviews?tab=calibration', [A], true),
  s('reviews-grades', '/reviews?tab=grades', [A]),
  s('one-on-ones-upcoming', '/one-on-ones', [E, M], true),
  s('one-on-ones-past', '/one-on-ones?tab=past', [M]),
  s('one-on-ones-actions', '/one-on-ones?tab=actions', [M]),
  s('one-on-ones-everyone', '/one-on-ones?tab=everyone', [A]),
  s('feedback-give', '/feedback', [E, M], true),
  s('feedback-about', '/feedback?tab=about', [E]),
  s('feedback-requested', '/feedback?tab=requested', [M]),
  s('feedback-given', '/feedback?tab=given', [M]),
  s('tasks', '/tasks', [E, M], true),
  s('insights-overview', '/insights', [M, A, H], true),
  s('insights-people', '/insights?tab=people', [A]),
  s('people-directory', '/people', [E, A], true),
  s('people-admin', '/people?view=admin', [A], true),
  s('people-departments', '/people?view=departments', [A]),
  s('me', '/me', [E], true),
];

/** The two sizes the app is checked at (360 is the narrowest a phone has, WCAG 1.4.10). */
export const SIZES = [
  { name: '1440', width: 1440, height: 900 },
  { name: '360', width: 360, height: 800 },
] as const;

/** One entry per (screen, persona). */
export function cases(only?: (screen: Screen) => boolean): { screen: Screen; persona: Persona }[] {
  return SCREENS.filter((screen) => only?.(screen) ?? true).flatMap((screen) => screen.personas.map((persona) => ({ screen, persona })));
}
