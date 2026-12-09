// The mail sender: a small port and its two implementations. `mailSenderFrom` picks one from the Worker's bindings:
//   1. SMTP (smtp.ts) when SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD and MAIL_FROM are all set;
//   2. otherwise the mail provider's send endpoint with a refresh token, when `GMAIL_SENDER`, `GMAIL_REFRESH_TOKEN` and
//      the existing sign-in client's `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` are all set (the send-only scope: it can
//      send, never read);
//   3. otherwise none, and `mailSenderFrom` answers null: an invitation is recorded as not sent and nothing else changes.
//
// What goes out holds no more than an invitation needs (invitation.ts): that the person was invited, by whom, and where
// to sign in.
//
// NOT VERIFIED AGAINST THE REAL SERVICE: the tests drive the mail API sender through a fake network (`Egress`) and the
// SMTP sender through a fake socket, so they prove the shape of what is sent and what happens when a step fails, not
// that a provider accepts it.
import { uuid } from '@pms/platform/ids';
import { createEgress, type Egress, type EgressRule } from '@pms/platform/net';
import type { Budget } from '@pms/platform/quota';
import { log } from '@pms/platform/log';
import type { MailMessage, MailResult, MailSender } from './mailTypes.ts';
import { buildMessage, parseMailbox } from './mime.ts';
import { smtpConfigFrom, smtpMailSender } from './smtp.ts';

export type { MailMessage, MailResult, MailSender } from './mailTypes.ts';

/** The send's result from any sender: its own account of it, or a yes or no. */
export async function deliverVia(sender: MailSender, message: MailMessage): Promise<MailResult> {
  if (sender.deliver !== undefined) return sender.deliver(message);
  return (await sender.send(message)) ? { ok: true } : { ok: false, step: 'send', code: null };
}

export interface MailApiConfig {
  /** The address the mail comes from: the account the refresh token belongs to. */
  readonly sender: string;
  readonly refreshToken: string;
  /** The sign-in client's id and secret, which the refresh token was issued to. */
  readonly clientId: string;
  readonly clientSecret: string;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

/** The two exact endpoints this sender may call. The web Worker's own list (net) has the token path but not the mail API's. */
export const MAIL_EGRESS: readonly EgressRule[] = [
  { host: 'oauth2.googleapis.com', paths: ['/token'] },
  { host: 'gmail.googleapis.com', paths: ['/gmail/v1/users/me/messages/send'] },
];

const present = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && !value.startsWith('<');

/** The configuration from the Worker's bindings, or null unless every one is set (a placeholder counts as unset). */
export function mailApiConfigFrom(env: Readonly<Record<string, unknown>>): MailApiConfig | null {
  const { GMAIL_SENDER: sender, GMAIL_REFRESH_TOKEN: refreshToken, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = env;
  if (!present(sender) || !present(refreshToken) || !present(clientId) || !present(clientSecret)) return null;
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sender.trim())) return null;
  return { sender: sender.trim(), refreshToken: refreshToken.trim(), clientId: clientId.trim(), clientSecret: clientSecret.trim() };
}

/** Header values hold one line: a line break in one would let a value add headers of its own. */
const oneLine = (value: string): string => value.replace(/[\r\n]+/g, ' ').trim();

const base64url = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};

/** The message as RFC 2822 text, which the send endpoint takes base64url-encoded as `raw`. */
export function rfc2822(from: string, message: MailMessage): string {
  const sender = parseMailbox(from);
  if (message.html !== undefined && sender !== null) {
    return buildMessage({
      from: sender,
      to: oneLine(message.to),
      subject: message.subject,
      text: message.text,
      html: message.html,
      date: message.date ?? null,
      messageId: `${uuid()}@${sender.address.split('@')[1] ?? 'localhost'}`,
      boundary: `=_pms_${uuid().replaceAll('-', '').slice(0, 20)}`,
    });
  }
  return [
    `From: ${oneLine(from)}`,
    `To: ${oneLine(message.to)}`,
    `Subject: ${oneLine(message.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    message.text,
  ].join('\r\n');
}

/** The mail API implementation. `egress` is the only way out (`createEgress(MAIL_EGRESS, budget)` in the Worker). */
export function mailApiSender(config: MailApiConfig, egress: Egress): MailSender {
  const failed = (step: string, status: number | null): MailResult => {
    // The step and the status only: never an address, a token or a body.
    log.warn('people.mail_failed', { transport: 'api', step, status });
    return { ok: false, step, code: status };
  };
  const deliver = async (message: MailMessage): Promise<MailResult> => {
    try {
      const token = await egress(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          refresh_token: config.refreshToken,
          grant_type: 'refresh_token',
        }).toString(),
      });
      if (!token.ok) return failed('token', token.status);
      const granted = (await token.json()) as { access_token?: unknown };
      if (typeof granted.access_token !== 'string' || granted.access_token === '') return failed('token', token.status);

      const sent = await egress(SEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${granted.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: base64url(rfc2822(config.sender, message)) }),
      });
      return sent.ok ? { ok: true } : failed('send', sent.status);
    } catch {
      return failed('network', null);
    }
  };
  return { send: async (message) => (await deliver(message)).ok, deliver };
}

/**
 * The Worker's sender: SMTP when its bindings are all set, otherwise the mail API through the allow-listed network when
 * its are, otherwise null.
 */
export function mailSenderFrom(env: Readonly<Record<string, unknown>>, budget: Budget): MailSender | null {
  const smtp = smtpConfigFrom(env);
  if (smtp !== null) return smtpMailSender(smtp, budget);
  const config = mailApiConfigFrom(env);
  return config === null ? null : mailApiSender(config, createEgress(MAIL_EGRESS, budget));
}
