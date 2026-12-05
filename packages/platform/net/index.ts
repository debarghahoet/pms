// The only way out of a Worker (07 AR-12, 08 §2.1 net/). Workers have no network egress control, so
// each Worker gets an allow-list of exact HTTPS endpoints, and every call counts against the
// invocation's subrequest budget (LL-13, §15.4). D10 removed the HR-system sync, so its hosts are gone.
import { AppError } from '../errors/index.ts';
import type { Budget } from '../quota/index.ts';

export interface EgressRule {
  readonly host: string;
  /** Exact paths; the query string is not part of the match. */
  readonly paths: readonly string[];
}

/** pms-web: Google sign-in only (07 §7.3 table, 08 §8.2). The authorisation endpoint is a browser redirect, not a fetch. */
export const WEB_EGRESS: readonly EgressRule[] = [
  { host: 'oauth2.googleapis.com', paths: ['/token'] }, // authorisation-code exchange
  { host: 'www.googleapis.com', paths: ['/oauth2/v3/certs'] }, // Google's JWKS
];

/** pms-jobs: the Gmail token refresh and send (§10.3), and the GraphQL Analytics API for quota watch (JOB-11). */
export const JOBS_EGRESS: readonly EgressRule[] = [
  { host: 'oauth2.googleapis.com', paths: ['/token'] }, // refresh-token exchange
  { host: 'gmail.googleapis.com', paths: ['/gmail/v1/users/me/messages/send'] }, // users.messages.send
  { host: 'api.cloudflare.com', paths: ['/client/v4/graphql'] }, // rows read and written today
];

/** HTTPS on the default port, no credentials in the URL, and an exact host and path from the list. */
export function egressAllowed(rules: readonly EgressRule[], url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    rules.some((r) => r.host === url.hostname && r.paths.includes(url.pathname))
  );
}

export type Fetcher = (url: URL, init: RequestInit) => Promise<Response>;
export type Egress = (url: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * A fetch limited to `rules`. A URL off the list is a bug (INTERNAL, reason `egress_denied`) and is
 * never sent. Redirects are returned, not followed, so a redirect can't leave the list. A call that
 * fails without a response is UPSTREAM_UNAVAILABLE; HTTP error statuses are the caller's to judge.
 */
export function createEgress(rules: readonly EgressRule[], budget: Budget, fetcher: Fetcher = (u, i) => fetch(u, i)): Egress {
  return async (input, init = {}) => {
    const url = URL.canParse(input) ? new URL(input) : undefined;
    if (url === undefined || !egressAllowed(rules, url)) throw new AppError('INTERNAL', { reason: 'egress_denied' });
    budget.countSubrequest();
    try {
      return await fetcher(url, { ...init, redirect: 'manual' });
    } catch (e) {
      throw new AppError('UPSTREAM_UNAVAILABLE', { reason: 'fetch_failed', cause: e });
    }
  };
}
