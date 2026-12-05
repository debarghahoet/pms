import { describe, expect, it } from 'vitest';
import { AppError } from '../errors/index.ts';
import { Budget, REQUEST_LIMITS } from '../quota/index.ts';
import { createEgress, egressAllowed, type Fetcher, JOBS_EGRESS, WEB_EGRESS } from './index';

const allowed = (rules: typeof WEB_EGRESS, url: string) => egressAllowed(rules, new URL(url));

function recorder() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url: url.href, init });
    return new Response('{}', { status: 200 });
  };
  return { calls, fetcher };
}

async function failure(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason}` : 'other';
  }
  return 'none';
}

describe('platform/net allow-lists', () => {
  it('lets pms-web reach only Google token exchange and JWKS', () => {
    expect(allowed(WEB_EGRESS, 'https://oauth2.googleapis.com/token')).toBe(true);
    expect(allowed(WEB_EGRESS, 'https://www.googleapis.com/oauth2/v3/certs')).toBe(true);
    expect(allowed(WEB_EGRESS, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send')).toBe(false);
    expect(allowed(WEB_EGRESS, 'https://api.cloudflare.com/client/v4/graphql')).toBe(false);
  });

  it('lets pms-jobs reach only the Gmail token and send endpoints and Cloudflare GraphQL', () => {
    expect(allowed(JOBS_EGRESS, 'https://oauth2.googleapis.com/token')).toBe(true);
    expect(allowed(JOBS_EGRESS, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send')).toBe(true);
    expect(allowed(JOBS_EGRESS, 'https://api.cloudflare.com/client/v4/graphql')).toBe(true);
    expect(allowed(JOBS_EGRESS, 'https://www.googleapis.com/oauth2/v3/certs')).toBe(false);
  });

  it('refuses everything else that looks close', () => {
    for (const url of [
      'http://oauth2.googleapis.com/token', // not HTTPS
      'https://oauth2.googleapis.com:8443/token', // another port
      'https://user:pw@oauth2.googleapis.com/token', // credentials
      'https://oauth2.googleapis.com.example.test/token', // look-alike host
      'https://evil.oauth2.googleapis.com/token', // subdomain
      'https://oauth2.googleapis.com./token', // trailing dot
      'https://oauth2.googleapis.com/token/extra', // longer path
      'https://oauth2.googleapis.com/%74oken', // encoded path
      'https://gmail.googleapis.com/gmail/v1/users/me/messages', // list, not send
      'https://gmail.googleapis.com/gmail/v1/users/me/settings/forwardingAddresses',
      'https://api.cloudflare.com/client/v4/accounts',
      'https://hr-system.example.test/api/v1/employees', // D10: no HR-system sync
    ]) {
      expect(allowed([...WEB_EGRESS, ...JOBS_EGRESS], url), url).toBe(false);
    }
    expect(allowed(WEB_EGRESS, 'https://OAUTH2.googleapis.com/token?x=1')).toBe(true); // host case and query are not part of the match
  });
});

describe('platform/net createEgress', () => {
  it('counts each call as a subrequest and never follows redirects', async () => {
    const budget = new Budget(REQUEST_LIMITS);
    const { calls, fetcher } = recorder();
    const egress = createEgress(WEB_EGRESS, budget, fetcher);
    const res = await egress('https://oauth2.googleapis.com/token', { method: 'POST', redirect: 'follow' });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.init).toMatchObject({ method: 'POST', redirect: 'manual' });
    expect(budget.usage().sr).toBe(1);
  });

  it('refuses a URL off the list before counting or sending it', async () => {
    const budget = new Budget(REQUEST_LIMITS);
    const { calls, fetcher } = recorder();
    const egress = createEgress(WEB_EGRESS, budget, fetcher);
    expect(await failure(egress('https://api.cloudflare.com/client/v4/graphql'))).toBe('INTERNAL:egress_denied');
    expect(await failure(egress('not a url'))).toBe('INTERNAL:egress_denied');
    expect(calls).toHaveLength(0);
    expect(budget.usage().sr).toBe(0);
  });

  it('stops at the subrequest budget without sending', async () => {
    const budget = new Budget({ queries: 1, subrequests: 2 });
    const { calls, fetcher } = recorder();
    const egress = createEgress(JOBS_EGRESS, budget, fetcher);
    await egress('https://api.cloudflare.com/client/v4/graphql');
    await egress('https://api.cloudflare.com/client/v4/graphql');
    expect(await failure(egress('https://api.cloudflare.com/client/v4/graphql'))).toBe('INTERNAL:subrequest_budget_exceeded');
    expect(calls).toHaveLength(2);
  });

  it('maps a call that never answers to UPSTREAM_UNAVAILABLE', async () => {
    const egress = createEgress(WEB_EGRESS, new Budget(REQUEST_LIMITS), async () => {
      throw new TypeError('network down');
    });
    expect(await failure(egress('https://www.googleapis.com/oauth2/v3/certs'))).toBe('UPSTREAM_UNAVAILABLE:fetch_failed');
  });

  it('returns HTTP error statuses to the caller', async () => {
    const egress = createEgress(JOBS_EGRESS, new Budget(REQUEST_LIMITS), async () => new Response('', { status: 429 }));
    expect((await egress('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST' })).status).toBe(429);
  });
});
