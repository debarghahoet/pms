// Staging's persona sign-in words (08 §A4.1a). Only staging's chunk imports this file (never ./copy.ts, which the
// production build's eager route file loads), so none of it reaches production's build.
import type { PersonaTeam } from '@pms/contracts/api';
import { IDENTITY_PROVIDER, OUTCOME_PAGES } from '../copy.ts';

/** The seed's areas, as the picker's groups (08 §A4.1a, "The personas"). */
export const TEAM_LABELS = {
  tech: 'Tech',
  product: 'Product',
  marketing: 'Marketing',
  hr_and_admin: 'HR and administration',
  edge_cases: 'Edge cases',
} as const satisfies Record<PersonaTeam, string>;

/** *(proposal: the text)* 08 §A4.1a gives only the held button's reason. */
export const PERSONA_COPY = {
  googleHeld: `${IDENTITY_PROVIDER} sign-in isn't set up on staging yet`,
  heading: 'Sign in as a persona',
  intro: "For the build team: a persona is a person in the seed, with that person's roles. Each sign-in needs the access code.",
  persona: 'Persona',
  choose: 'Choose a persona',
  accessCode: 'Access code',
  signIn: 'Sign in as this persona',
  stepUpBody: (persona: string) => `Enter the access code to carry on as ${persona}.`,
  confirm: 'Confirm',
} as const;

export const PERSONA_MESSAGES = {
  choosePersona: 'Choose a persona.',
  enterCode: 'Enter the access code.',
  wrongCode: "That access code isn't right. Check it and try again.",
  tooMany: OUTCOME_PAGES.too_many_attempts.body,
  failed: "Sign-in didn't finish. Try again.",
  listFailed: "The personas couldn't load. Reload the page to try again.",
  notHere: "Persona sign-in isn't set up on this deployment.",
} as const;
