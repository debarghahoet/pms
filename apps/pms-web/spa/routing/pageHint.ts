// The page-shape hint (apps/pms-web/src/http.ts, `UI_HINT_COOKIE`): the person's capabilities and whether an admin is viewing as them, in a
// cookie the sign-in and every session read set. The first paint of a visit draws the page's skeleton before the session read has answered,
// and a skeleton's boxes depend on the role (a manager's Team tab, an admin's table), so it reads this, synchronously, to draw its final
// boxes at once. It is a hint for drawing only: nothing is allowed or refused by it, the session read replaces it, and a wrong one (a
// cookie from another person or an old role) is only a skeleton that is redrawn when the session answers.
import { Capability, type Session } from '@pms/contracts/api';

const COOKIE = '__Host-pms_ui';

export interface PageHint {
  readonly capabilities: Session['capabilities'];
  /** An admin is viewing as this person, and the viewing has not run out: the first paint draws the view-as bar. */
  readonly viewing: boolean;
  /** When that viewing ends (an ISO instant); null when nobody is viewing. */
  readonly viewingUntil: string | null;
}

/** The hint in `cookie` (a `document.cookie` string), or undefined when there is none or it is not one. */
export function parsePageHint(cookie: string, now: number = Date.now()): PageHint | undefined {
  const found = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
  if (found === undefined) return undefined;
  try {
    const raw: unknown = JSON.parse(decodeURIComponent(found.slice(COOKIE.length + 1)));
    if (typeof raw !== 'object' || raw === null) return undefined;
    const { c, v, x } = raw as { c?: unknown; v?: unknown; x?: unknown };
    const capabilities = Capability.array().safeParse(c);
    if (!capabilities.success || typeof v !== 'boolean') return undefined;
    // a viewing counts only with an end that is still ahead: no bar is drawn for one that has run out, so none appears and goes
    const until = typeof x === 'string' && Date.parse(x) > now ? x : null;
    return { capabilities: capabilities.data, viewing: v && until !== null, viewingUntil: v ? until : null };
  } catch {
    return undefined;
  }
}

/** The hint this page load was given. Read where it is used: a cookie is cheap to read, and sign-in or a session read may have set it since. */
export const pageHint = (): PageHint | undefined => (typeof document === 'undefined' ? undefined : parsePageHint(document.cookie));

/** Takes the hint away: the person signed out, or the server says nobody is signed in. A cookie of the `__Host-` kind is deleted the way it was set. */
export function clearPageHint(): void {
  if (typeof document !== 'undefined') document.cookie = `${COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
}

/** The key of the role a skeleton is drawn for (a session's or a hint's): two skeletons with the same key have the same boxes. */
export const roleKey = (of: Pick<PageHint, 'capabilities' | 'viewing'> | Pick<Session, 'capabilities' | 'viewingAs'> | undefined): string => {
  if (of === undefined) return 'none';
  const viewing = 'viewing' in of ? of.viewing : of.viewingAs != null;
  return `${[...of.capabilities].sort().join(',')}${viewing ? ':viewing' : ''}`;
};

/**
 * Who a page's skeleton is drawn for while the session bootstrap is still running: the capabilities the sign-in left in the hint, or nobody's,
 * with none, when there is no hint. Nothing reads this but a skeleton, and nothing is written with it: the shell shows no page's data, and a
 * page with data is drawn only under the real session.
 */
export function hintedSession(): Session {
  const hint = pageHint();
  return {
    // a no-break space, not nothing: the open sidebar's foot draws the name over the role, and an empty name would take no line
    person: { id: '00000000-0000-4000-8000-000000000000', displayName: '\u00a0', status: 'active' },
    via: 'google',
    roles: [],
    prefs: { firstRunSeen: true, guideSeen: {} },
    mode: 'normal',
    viewingAs: hint?.viewing && hint.viewingUntil !== null ? { displayName: '', startedAt: '1970-01-01T00:00:00.000Z', expiresAt: hint.viewingUntil } : null,
    notice: null,
    stepUpUntil: null,
    idleLimitSeconds: 1800,
    absoluteExpiresAt: '2100-01-01T00:00:00.000Z',
    capabilities: hint?.capabilities ?? [],
    banners: { actingFor: [], rolesPaused: false, hotfixes: [], guidesUpdated: [], pause: null },
  };
}
