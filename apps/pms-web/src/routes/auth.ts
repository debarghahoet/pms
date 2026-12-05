// API-004 step-up (08 §8.4, §A4.1a). A persona session goes to SCR-01's persona step-up form; a Google session to
// Google with §8.4's claims request. Each route lists its §7.1 steps.
import type { PersonaDirectory } from '@pms/access';
import { PERSONA_STEP_UP_PATH, StepUpQuery } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { principal, rateLimit, readQuery, requireSession, type RouteDef, sessionKey } from '../http';

/** `/sign-in/step-up?persona=<key>&return=<path>`: the form shows that persona with no choice (§A4.1a). */
function personaStepUpUrl(persona: string, ret: string | undefined): string {
  const q = new URLSearchParams({ persona });
  if (ret !== undefined) q.set('return', ret);
  return `${PERSONA_STEP_UP_PATH}?${q.toString()}`;
}

/** `personaOn`: this build serves API-164, so a persona session can step up here. */
export function stepUpRoute(personas: PersonaDirectory, personaOn: boolean): RouteDef {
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
          const persona = personaOn ? personas.byPersonId(p.personId) : undefined;
          if (persona === undefined) throw new AppError('FORBIDDEN', { reason: 'persona_step_up_unavailable' });
          return c.redirect(personaStepUpUrl(persona.key, q.return), 302);
        }
        // A Google session steps up at Google (§8.4): WI-LL-08's Google wiring.
        throw new AppError('INTERNAL', { reason: 'identity_provider_missing' });
      },
    ],
  };
}
