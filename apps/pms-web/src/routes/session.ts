// API-003 sign-out and API-005 the session (08 §7.3, §8.3, §8.5). Each route lists its §7.1 steps.
import { sessionView, signOut } from '@pms/access';
import { clearSessionCookie, csrf, origin, principal, rateLimit, requireSession, type RouteDef, sessionKey, setUiHint } from '../http';

export const logout: RouteDef = {
  id: 'API-003',
  method: 'POST',
  path: '/auth/logout',
  steps: [
    rateLimit('RL_SENSITIVE', sessionKey),
    requireSession,
    csrf,
    async (c) => {
      await signOut(c.env.DB, principal(c), await origin(c), c.var.now, c.var.budget);
      clearSessionCookie(c);
      return c.body(null, 204);
    },
  ],
};

export const session: RouteDef = {
  id: 'API-005',
  method: 'GET',
  path: '/api/v1/session',
  steps: [
    rateLimit('RL_API', sessionKey),
    requireSession,
    async (c) => {
      const view = await sessionView(c.env.DB, principal(c), c.var.now, c.var.budget);
      setUiHint(c, view); // the page-shape hint follows the session: a change of role shows at the next load
      return c.json(view);
    },
  ],
};
