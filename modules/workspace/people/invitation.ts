// An invitation: one `ws_invitation` row per person and, when a mail sender is configured, one short message that says
// nothing but that the person was invited and where to sign in. The people table's "Copy invitation" composes the same
// words in the browser, so an admin can always hand the message over some other way.
import { uuid } from '@pms/platform/ids';
import type { WsPeopleInvitation } from '@pms/contracts/api';
import { prepare, type Stmt, type WsContext } from '../core/index.ts';
import type { MailSender } from './mail.ts';

export const INVITATION_SUBJECT = 'You have been invited to the performance workspace';

/** The whole message: no name, no role, no details of any kind. */
export function invitationText(appOrigin: string): string {
  const where = appOrigin === '' ? 'the address you were given' : appOrigin;
  return `You have been invited to the performance workspace. Sign in with your work Google account at ${where}.`;
}

export interface Sent {
  readonly sendState: WsPeopleInvitation['sendState'];
  /** The instant a message went out; null when none did. */
  readonly sentAt: string | null;
}

/** Sends the invitation when a sender is configured. A failed send is a state, never an error: the person exists. */
export async function sendInvitation(ctx: WsContext, mailer: MailSender | null, to: string): Promise<Sent> {
  if (mailer === null) return { sendState: 'not_configured', sentAt: null };
  const accepted = await mailer.send({ to, subject: INVITATION_SUBJECT, text: invitationText(ctx.appOrigin) });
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
