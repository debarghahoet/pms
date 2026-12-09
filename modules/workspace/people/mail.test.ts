// The mail sender, driven through a fake network: the shape of the two requests it makes (the token exchange and the
// send), what the message holds, and what happens when either step or the network fails. It proves nothing about the
// real service, which this environment cannot reach: that part is UNVERIFIED.
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import { createEgress } from '@pms/platform/net';
import { describe, expect, it } from 'vitest';
import { invitationText } from './invitation.ts';
import { mailApiConfigFrom, mailApiSender, MAIL_EGRESS, mailSenderFrom, rfc2822 } from './mail.ts';
import { allowedDomains } from './rules.ts';

const ENV = {
  GMAIL_SENDER: 'workspace.sender@synthetic.example',
  GMAIL_REFRESH_TOKEN: 'refresh-token-value',
  OIDC_CLIENT_ID: 'client-id-value',
  OIDC_CLIENT_SECRET: 'client-secret-value',
};

interface Seen {
  readonly url: string;
  readonly init: RequestInit;
}

/** A network of two answers, in order, that remembers what it was asked. */
function fakeNetwork(answers: readonly (Response | Error)[]) {
  const seen: Seen[] = [];
  const queue = [...answers];
  const fetcher = async (url: URL, init: RequestInit): Promise<Response> => {
    seen.push({ url: url.toString(), init });
    const next = queue.shift();
    if (next === undefined) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  };
  return { seen, egress: createEgress(MAIL_EGRESS, new Budget(REQUEST_LIMITS), fetcher) };
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const message = { to: 'tech.engineer.a@synthetic.example', subject: 'You have been invited', text: invitationText('https://app.synthetic.example') };
const config = mailApiConfigFrom(ENV);

describe('the configuration', () => {
  it('exists only when every binding is set', () => {
    expect(config).toEqual({ sender: ENV.GMAIL_SENDER, refreshToken: ENV.GMAIL_REFRESH_TOKEN, clientId: ENV.OIDC_CLIENT_ID, clientSecret: ENV.OIDC_CLIENT_SECRET });
    for (const key of Object.keys(ENV)) expect(mailApiConfigFrom({ ...ENV, [key]: undefined }), key).toBeNull();
    expect(mailApiConfigFrom({ ...ENV, GMAIL_REFRESH_TOKEN: '  ' })).toBeNull();
    expect(mailApiConfigFrom({ ...ENV, GMAIL_SENDER: '<set by the deploy>' })).toBeNull();
    expect(mailApiConfigFrom({ ...ENV, GMAIL_SENDER: 'not an address' })).toBeNull();
    expect(mailApiConfigFrom({})).toBeNull();
    expect(mailSenderFrom({}, new Budget(REQUEST_LIMITS))).toBeNull();
    expect(mailSenderFrom(ENV, new Budget(REQUEST_LIMITS))).not.toBeNull();
  });
});

describe('the mail API sender', () => {
  it('exchanges the refresh token, then sends the message once, as plain text', async () => {
    const net = fakeNetwork([json({ access_token: 'access-token-value' }), json({ id: 'sent' })]);
    expect(await mailApiSender(config ?? fail(), net.egress).send(message)).toBe(true);

    expect(net.seen).toHaveLength(2);
    expect(net.seen[0]?.url).toBe('https://oauth2.googleapis.com/token');
    const form = new URLSearchParams(String(net.seen[0]?.init.body));
    expect(Object.fromEntries(form)).toEqual({
      client_id: ENV.OIDC_CLIENT_ID,
      client_secret: ENV.OIDC_CLIENT_SECRET,
      refresh_token: ENV.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    });

    expect(net.seen[1]?.url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(net.seen[1]?.init.method).toBe('POST');
    expect((net.seen[1]?.init.headers as Record<string, string>).Authorization).toBe('Bearer access-token-value');
    const { raw } = JSON.parse(String(net.seen[1]?.init.body)) as { raw: string };
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/); // base64url, no padding
    const text = atob(raw.replaceAll('-', '+').replaceAll('_', '/'));
    expect(text).toContain(`From: ${ENV.GMAIL_SENDER}`);
    expect(text).toContain(`To: ${message.to}`);
    expect(text).toContain('Subject: You have been invited');
    expect(text).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(text.endsWith(message.text)).toBe(true);
  });

  it('says false, and sends nothing, when the token exchange is refused or answers without a token', async () => {
    const refused = fakeNetwork([json({ error: 'invalid_grant' }, 400)]);
    expect(await mailApiSender(config ?? fail(), refused.egress).send(message)).toBe(false);
    expect(refused.seen).toHaveLength(1);
    const empty = fakeNetwork([json({})]);
    expect(await mailApiSender(config ?? fail(), empty.egress).send(message)).toBe(false);
    expect(empty.seen).toHaveLength(1);
  });

  it('says false when the send is refused, or the network fails at either step', async () => {
    expect(await mailApiSender(config ?? fail(), fakeNetwork([json({ access_token: 't' }), json({}, 403)]).egress).send(message)).toBe(false);
    expect(await mailApiSender(config ?? fail(), fakeNetwork([new Error('offline')]).egress).send(message)).toBe(false);
    expect(await mailApiSender(config ?? fail(), fakeNetwork([json({ access_token: 't' }), new Error('offline')]).egress).send(message)).toBe(false);
  });

  it('cannot reach any other address, whatever it is given', async () => {
    const net = fakeNetwork([]);
    await expect(net.egress('https://gmail.googleapis.com/gmail/v1/users/me/messages', {})).rejects.toMatchObject({ code: 'INTERNAL' });
    await expect(net.egress('https://example.invalid/', {})).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(net.seen).toHaveLength(0);
  });
});

describe('the message', () => {
  it('keeps a header on one line, so a value cannot add headers of its own', () => {
    const text = rfc2822('a@synthetic.example', { to: 'b@synthetic.example\r\nBcc: c@synthetic.example', subject: 'Hello\nBcc: d@synthetic.example', text: 'Body' });
    expect(text.split('\r\n').filter((line) => line.startsWith('Bcc:'))).toEqual([]);
  });

  it('says only that the person was invited and where to sign in', () => {
    expect(invitationText('https://app.synthetic.example')).toBe(
      'You have been invited to the performance workspace. Sign in with your work Google account at https://app.synthetic.example.',
    );
    expect(invitationText('')).toContain('the address you were given');
  });
});

describe('the domains an address may be in', () => {
  it('are ALLOWED_HD as sign-in reads it, plus synthetic.example outside production', () => {
    expect(allowedDomains({ ALLOWED_HD: 'Work.Synthetic.Example, other.synthetic.example ,', ENVIRONMENT: 'production' })).toEqual(['work.synthetic.example', 'other.synthetic.example']);
    expect(allowedDomains({ ALLOWED_HD: '<set by deploy-prod from ALLOWED_HD>', ENVIRONMENT: 'production' })).toEqual([]);
    expect(allowedDomains({ ENVIRONMENT: 'production' })).toEqual([]);
    expect(allowedDomains({ ALLOWED_HD: 'work.synthetic.example', ENVIRONMENT: 'staging' })).toEqual(['work.synthetic.example', 'synthetic.example']);
    expect(allowedDomains({})).toEqual(['synthetic.example']);
  });
});

function fail(): never {
  throw new Error('no configuration');
}
