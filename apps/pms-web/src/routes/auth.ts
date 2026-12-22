// API-004 step-up (08 §8.4, §A4.1a). A persona session goes to SCR-01's persona step-up form; a Google session to
// Google again, asking for a sign-in no older than 12 hours (`max_age`), in a build that serves Google's sign-in.
import { employeeNumberOf, type IdentityProvider, type Persona, type PersonaDirectory, workEmailOf } from '@pms/access';
import { PERSONA_STEP_UP_PATH, StepUpQuery } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { type AppContext, principal, rateLimit, readQuery, requireSession, type RouteDef, sessionKey } from '../http';
import { HOME_PATH, startSignIn } from './google';
import { mappedEmails } from './personaEmails';

/** `/sign-in/step-up?persona=<key>&return=<path>`: the form shows that persona with no choice (§A4.1a). */
function personaStepUpUrl(persona: string, ret: string | undefined): string {
  const q = new URLSearchParams({ persona });
  if (ret !== undefined) q.set('return', ret);
  return `${PERSONA_STEP_UP_PATH}?${q.toString()}`;
}

/**
 * The persona a session's person is: the one PERSONA_EMAILS maps to their work email, else the one with their employee number. A persona
 * whose key is mapped to somebody is only ever that person's, so it is never offered on an employee number.
 */
async function personaOf(c: AppContext, personas: PersonaDirectory, personId: string): Promise<Persona | undefined> {
  const emails = mappedEmails(c.env);
  if (emails.size > 0) {
    const email = (await workEmailOf(c.env.DB, personId, c.var.budget))?.toLowerCase();
    const mapped = personas.list.find((p) => email !== undefined && emails.get(p.key) === email);
    if (mapped !== undefined) return mapped;
  }
  const n = await employeeNumberOf(c.env.DB, personId, c.var.budget);
  const seeded = n === null ? undefined : personas.byEmployeeNumber(n);
  return seeded === undefined || seeded.mappedOnly === true || emails.has(seeded.key) ? undefined : seeded;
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
          const persona = personaOn ? await personaOf(c, personas, p.personId) : undefined;
          if (persona === undefined) throw new AppError('FORBIDDEN', { reason: 'persona_step_up_unavailable' });
          return c.redirect(personaStepUpUrl(persona.key, q.return), 302);
        }
        if (identity === undefined) throw new AppError('FORBIDDEN', { reason: 'google_step_up_unavailable' });
        return startSignIn(c, identity, 'step_up', q.return ?? HOME_PATH, p.sessionIdHash);
      },
    ],
  };
}
