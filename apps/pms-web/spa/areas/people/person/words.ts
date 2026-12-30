import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { formatDate, istDateOf } from '../../../format.ts';
import { PEOPLE } from '../copy.ts';

/** How an invitation stands, in words: when it was sent, or why it was not. */
export function invitationWords(admin: WsPeopleAdminRow): string {
  const { invitation } = admin;
  if (invitation === null) return admin.state === 'invited' && admin.canSignIn === true ? PEOPLE.details.notSentYet : PEOPLE.admin.invitationNone;
  if (invitation.sendState === 'sent' && invitation.lastSentAt !== null) return PEOPLE.admin.sentOn(formatDate(istDateOf(invitation.lastSentAt)));
  return PEOPLE.admin.invitation[invitation.sendState];
}
