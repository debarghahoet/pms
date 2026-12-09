// The mail sender: a small port and its one implementation, which sends through the mail provider's send endpoint with a
// refresh token. It is built only when its bindings are all present (`GMAIL_SENDER`, `GMAIL_REFRESH_TOKEN`, and the
// existing sign-in client's `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`); without them `mailSenderFrom` answers null and
// nothing else changes. The scope the token needs is the send-only one: it can send, never read.
//
// What goes out is content-free (invitation.ts): an invitation says the person was invited and where to sign in.
//
// NOT VERIFIED AGAINST THE REAL SERVICE: the tests drive the sender through a fake network (`Egress`), so they prove the
// request's shape (the token exchange, the send, the message) and what happens when either step fails, not that Google
// accepts it.
import { createEgress, type Egress, type EgressRule } from '@pms/platform/net';
import type { Budget } from '@pms/platform/quota';
import { log } from '@pms/platform/log';

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  /** Plain text, ASCII. */
  readonly text: string;
}

/** The port the people module sends invitations through. */
export interface MailSender {
  /** True when the provider accepted the message; false for any failure. Never throws and never logs an address. */
  send(message: MailMessage): Promise<boolean>;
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
  const failed = (step: string, status: number | null): false => {
    // The step and the status only: never an address, a token or a body.
    log.warn('people.mail_failed', { step, status });
    return false;
  };
  return {
    async send(message) {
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
        return sent.ok ? true : failed('send', sent.status);
      } catch {
        return failed('network', null);
      }
    },
  };
}

/** The Worker's sender: the mail API through the allow-listed network, or null when the bindings are not all set. */
export function mailSenderFrom(env: Readonly<Record<string, unknown>>, budget: Budget): MailSender | null {
  const config = mailApiConfigFrom(env);
  return config === null ? null : mailApiSender(config, createEgress(MAIL_EGRESS, budget));
}
