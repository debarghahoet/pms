// Staging's persona sign-in, API-163 and API-164 (08 §A4.1a, WI-LL-55). routes.ts registers these only when guard 1
// holds. Nothing reaches D1 before the sign-in limit and the access code pass (AZ-13): a wrong code is a log line.
import {
  codeMatches,
  type Ineligible,
  listedPersonas,
  loadPrincipal,
  newSessionId,
  type PersonaDirectory,
  personaPersonId,
  personaSignIn,
  personaStepUp,
  sessionIdHash,
} from '@pms/access';
import { type PersonaList, type PersonaRefusal, PersonaSignInBody } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import {
  addressKey,
  type AppContext,
  bodyLimit,
  csrf,
  origin,
  rateLimit,
  readJson,
  type RouteDef,
  secret,
  sessionCookie,
  setSessionCookie,
  setUiHintFor,
} from '../http';
import { mappedEmails } from './personaEmails';
import { googleConfigured } from './google';

/** The global lock answers MAINTENANCE (§7.2); the person's own state, 403 with the outcome page to show (09 §4.1). */
function refused(outcome: Ineligible | 'locked'): AppError {
  if (outcome === 'locked') return new AppError('MAINTENANCE', { reason: 'sign_in_locked' });
  const details: PersonaRefusal = { outcome };
  return new AppError('FORBIDDEN', { details, reason: `sign_in_${outcome}` });
}

/**
 * API-164 `step_up`: the current session, read only now that the code has matched. Past that point a 401 can't mean
 * a wrong code, so no session, or one the server doesn't hold, answers SESSION_ENDED like an expired one: SCR-01's
 * form reads UNAUTHENTICATED as a wrong code (§A4.1a step 2).
 */
async function currentSession(c: AppContext, pepper: string) {
  const sid = sessionCookie(c);
  if (sid === undefined) throw new AppError('SESSION_ENDED', { reason: 'step_up_no_session' });
  try {
    const p = await loadPrincipal(c.env.DB, await sessionIdHash(sid, pepper), c.var.now, c.var.budget);
    c.set('principal', p);
    return p;
  } catch (e) {
    if (e instanceof AppError && e.code === 'UNAUTHENTICATED') throw new AppError('SESSION_ENDED', { reason: 'step_up_session_unknown', cause: e });
    throw e;
  }
}

/** `googleSignIn`: whether this build serves Google's sign-in, so SCR-01 never enables a button that leads nowhere. */
export function personaRoutes(personas: PersonaDirectory, googleServed: boolean): readonly RouteDef[] {
  const list: RouteDef = {
    id: 'API-163',
    method: 'GET',
    path: '/auth/personas',
    steps: [
      rateLimit('RL_SIGNIN', addressKey),
      async (c) => {
        const body: PersonaList = {
          items: listedPersonas(personas.list, mappedEmails(c.env)).map(({ key, label, team, roles }) => ({ key, label, team, roles: [...roles] })),
          googleSignIn: googleServed && googleConfigured(c.env),
        };
        return c.json(body);
      },
    ],
  };

  const signIn: RouteDef = {
    id: 'API-164',
    method: 'POST',
    path: '/auth/persona',
    steps: [
      bodyLimit,
      rateLimit('RL_SIGNIN', addressKey),
      csrf,
      async (c) => {
        const body = await readJson(c, PersonaSignInBody);
        if (!(await codeMatches(body.accessCode, secret(c, 'PERSONA_ACCESS_CODE')))) {
          throw new AppError('UNAUTHENTICATED', { reason: 'persona_code_wrong' });
        }
        const persona = personas.byKey(body.key);
        const email = persona === undefined ? undefined : mappedEmails(c.env).get(persona.key);
        // a persona that exists only through the map is as unknown as any other key while unmapped
        if (persona === undefined || (persona.mappedOnly === true && email === undefined)) throw new AppError('VALIDATION_FAILED', { details: { fields: ['key'] }, reason: 'persona_unknown' });
        const pepper = secret(c, 'SESSION_PEPPER');
        const sid = newSessionId();
        const ctx = { sessionIdHash: await sessionIdHash(sid, pepper), now: c.var.now, origin: await origin(c) };
        if (body.mode === 'login') {
          const result = await personaSignIn(c.env.DB, persona, ctx, c.var.budget, email);
          if (!result.ok) throw refused(result.outcome);
        } else {
          const p = await currentSession(c, pepper);
          // A Google session can't step up here, and a persona session only as its own persona (§A4.1a).
          const own = p.via === 'persona' && (await personaPersonId(c.env.DB, persona, email, c.var.budget)) === p.personId;
          if (!own) throw new AppError('FORBIDDEN', { reason: 'step_up_other_persona' });
          await personaStepUp(c.env.DB, p, persona.key, ctx, c.var.budget);
        }
        setSessionCookie(c, sid);
        await setUiHintFor(c, ctx.sessionIdHash);
        return c.body(null, 204);
      },
    ],
  };

  return [list, signIn];
}
