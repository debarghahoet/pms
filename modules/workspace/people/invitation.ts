// An invitation: one `ws_invitation` row per person and, when a mail sender is configured, one email (invitationEmail.ts)
// that says the person was invited, by whom, and where to sign in. It holds nothing else about them: no role, no details.
// The people table's "Copy invitation" composes the same words in the browser, so an admin can always hand the message
// over some other way.
import { uuid } from '@pms/platform/ids';
import type { WsPeopleInvitation } from '@pms/contracts/api';
import { prepare, type Stmt, type WsContext, wsFirst } from '../core/index.ts';
import { deliverVia, type MailResult, type MailSender } from './mail.ts';
import { invitationEmail, invitationSubject } from './invitationEmail.ts';
import { hasCompanyAddress } from './rules.ts';

export { invitationText } from './invitationEmail.ts';

/** The subject when the organisation has no name set. */
export const INVITATION_SUBJECT = invitationSubject();

/** The organisation's name for the email's wording: ORG_NAME when it is set, otherwise none. */
export function orgNameFrom(env: Readonly<Record<string, unknown>>): string | null {
  const value = env.ORG_NAME;
  return typeof value === 'string' && value.trim() !== '' && !value.startsWith('<') ? value.trim() : null;
}

/** The signed-in admin's display name, for "X invited you". */
async function actorName(ctx: WsContext): Promise<string | null> {
  const row = await wsFirst<{ display_name: string }>(ctx, 'SELECT display_name FROM person WHERE id = :id', { id: ctx.actor.personId });
  return row?.display_name ?? null;
}

/** The invitation as a message to `to`, from the signed-in admin: subject, text and HTML. */
export async function invitationMessage(ctx: WsContext, to: string): Promise<{ to: string; subject: string; text: string; html: string; date: string }> {
  const email = invitationEmail({ appOrigin: ctx.appOrigin, orgName: orgNameFrom(ctx.env), invitedBy: await actorName(ctx) });
  return { to, ...email, date: ctx.now };
}

/** Sends the invitation to the admin's own address as a test, and says how it went. */
export async function sendTestInvitation(ctx: WsContext, mailer: MailSender, to: string): Promise<MailResult> {
  return deliverVia(mailer, await invitationMessage(ctx, to));
}

export interface Sent {
  readonly sendState: WsPeopleInvitation['sendState'];
  /** The instant a message went out; null when none did. */
  readonly sentAt: string | null;
}

/**
 * Sends the invitation when a sender is configured and the address is on a company domain (no mail goes to a personal one).
 * A failed send is a state, never an error: the person exists.
 */
export async function sendInvitation(ctx: WsContext, mailer: MailSender | null, to: string): Promise<Sent> {
  if (mailer === null || !hasCompanyAddress(ctx.env, to)) return { sendState: 'not_configured', sentAt: null };
  const accepted = await mailer.send(await invitationMessage(ctx, to));
  return accepted ? { sendState: 'sent', sentAt: ctx.now } : { sendState: 'failed', sentAt: null };
}

/**
 * The person's invitation row, made or updated: the state of the latest attempt, and the time of the last message that
 * went out (kept when a later attempt fails). `invited_at` stays the first time.
 */
export function invitationStmt(ctx: WsContext, personId: string, email: string, sent: Sent, id: string = uuid()): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO ws_invitation (id, person_id, email, invited_by_person_id, invited_at, last_sent_at, send_state, accepted_at)
     VALUES (:id, :p, :email, :by, :now, :sentAt, :state, NULL)
     ON CONFLICT (person_id) DO UPDATE SET email = excluded.email, send_state = excluded.send_state,
       last_sent_at = COALESCE(excluded.last_sent_at, ws_invitation.last_sent_at)`,
    { id, p: personId, email, by: ctx.actor.personId, now: ctx.now, sentAt: sent.sentAt, state: sent.sendState },
  );
}

/** A statement that reads the invitation back, for the same batch. */
export function invitationReadStmt(ctx: WsContext, personId: string): Stmt {
  return prepare(ctx.db, 'SELECT send_state, invited_at, last_sent_at FROM ws_invitation WHERE person_id = :p', { p: personId });
}

/** The row `invitationReadStmt` read; an invitation written in the same batch is always there. */
export function toInvitation(row: Readonly<Record<string, unknown>> | undefined): WsPeopleInvitation {
  if (row === undefined) throw new Error('invitation_missing_after_write');
  return {
    sendState: row.send_state as WsPeopleInvitation['sendState'],
    invitedAt: String(row.invited_at),
    lastSentAt: (row.last_sent_at as string | null) ?? null,
  };
}
