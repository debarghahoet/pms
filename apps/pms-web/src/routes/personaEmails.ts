// PERSONA_EMAILS, staging's map from persona keys to real people's work emails, as the persona routes read it.
import { personaEmails } from '@pms/access';
import { log } from '@pms/platform/log';
import type { Bindings } from '../http';

/** A value that isn't the expected JSON counts as unset, and the log says so without it (it holds real addresses). */
export function mappedEmails(env: Partial<Bindings>): ReadonlyMap<string, string> {
  const emails = personaEmails(env.PERSONA_EMAILS);
  if (emails !== null) return emails;
  log.warn('auth.persona_emails_invalid', {});
  return new Map();
}
