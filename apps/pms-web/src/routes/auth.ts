// API-004 step-up (08 §8.4, §A4.1a). A persona session goes to SCR-01's persona step-up form; a Google session to
// Google again, asking for a sign-in no older than 12 hours (`max_age`), in a build that serves Google's sign-in.
import { employeeNumberOf, type IdentityProvider, type PersonaDirectory } from '@pms/access';
import { PERSONA_STEP_UP_PATH, StepUpQuery } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { principal, rateLimit, readQuery, requireSession, type RouteDef, sessionKey } from '../http';
import { HOME_PATH, startSignIn } from './google';

/** `/sign-in/step-up?persona=<key>&return=<path>`: the form shows that persona with no choice (§A4.1a). */
function personaStepUpUrl(persona: string, ret: string | undefined): string {
  const q = new URLSearchParams({ persona });
  if (ret !== undefined) q.set('return', ret);
  return `${PERSONA_STEP_UP_PATH}?${q.toString()}`;
}

/** `personaOn`: this build serves API-164. `identity`: this build serves API-001 and API-002. */
export function stepUpRoute(personas: PersonaDirectory, personaOn: boolean, identity: IdentityProvider | undefined): RouteDef {
  return {
    id: 'API-004',
    method: 'GET',
    path: '/auth/step-up',
    steps: [
      rateLimit('RL_SENSITIVE', sessionKey),
      requireSession,
      async (c) => {
        const q = readQuery(c, StepUpQuery);
        const p = principal(c);
        if (p.via === 'persona') {
          const n = personaOn ? await employeeNumberOf(c.env.DB, p.personId, c.var.budget) : null;
          const persona = n === null ? undefined : personas.byEmployeeNumber(n);
          if (persona === undefined) throw new AppError('FORBIDDEN', { reason: 'persona_step_up_unavailable' });
          return c.redirect(personaStepUpUrl(persona.key, q.return), 302);
        }
        if (identity === undefined) throw new AppError('FORBIDDEN', { reason: 'google_step_up_unavailable' });
        return startSignIn(c, identity, 'step_up', q.return ?? HOME_PATH, p.sessionIdHash);
      },
    ],
  };
}
