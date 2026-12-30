// The owner's matching rules (29 Dec; docs/dev/pilot.md): which person here a Keka employee is, and what differs. Pure, and the one
// place the rules are written: the preview and the import (keka-run.ts) and the webhook (keka-apply.ts) each look the three
// candidates up their own way and ask here. A mismatch is reported or held for an HR admin, never guessed, and it never changes what
// anyone can do.
import type { PilotKekaMismatchKind } from '@pms/contracts/api';

/** A person here, as much of them as matching reads. */
export interface MatchPerson {
  readonly id: string;
  readonly hr_system_id: string | null;
  readonly work_email: string;
  readonly employee_number: string | null;
}

export interface MatchFinding {
  readonly kind: PilotKekaMismatchKind;
  /** The person here it is about, if there is one. */
  readonly personId: string | null;
}

export interface MatchCandidates<P extends MatchPerson> {
  /** Linked to this Keka id. */
  readonly byKekaId: P | null;
  /** Holds Keka's work email. */
  readonly byEmail: P | null;
  /** Holds Keka's company code. */
  readonly byCode: P | null;
}

export type Match<P extends MatchPerson> =
  /** `linked`: already linked to this Keka id. `link`: matched by work email, to be linked. `fillCode`: the company code to give them. */
  | { readonly action: 'linked' | 'link'; readonly person: P; readonly fillCode: string | null; readonly findings: readonly MatchFinding[] }
  | { readonly action: 'create'; readonly companyCode: string | null; readonly findings: readonly MatchFinding[] }
  /** Nothing is linked, created or written: an HR admin looks. */
  | { readonly action: 'held'; readonly reason: 'email_linked_elsewhere' | 'email_matches_code_differs' | 'code_matches_email_differs'; readonly person: P; readonly findings: readonly MatchFinding[] };

export interface MatchEmployee {
  readonly id: string;
  readonly email: string | null;
  readonly employeeNumber: string | null;
}

/** An address on one of the company's sign-in domains (ALLOWED_HD): only such an address can sign in. */
export function onCompanyDomain(email: string | null, domains: readonly string[]): boolean {
  return email !== null && domains.includes(email.slice(email.lastIndexOf('@') + 1));
}

/**
 * The address tools/pilot-staging-generic-names.mjs gives a masked person (no mail reaches it). On a build with persona sign-in,
 * which is staging, what differs from Keka for them is the mask itself.
 */
const MASKED_DOMAIN = 'example.test';

/**
 * `masked`: a build with persona sign-in (staging). There a linked person with a masked address is left exactly as they are and
 * nothing is reported for them, since a report keeps Keka's real name, address and code, which staging must not show (owner, 28 Dec).
 */
export function matchKekaPerson<P extends MatchPerson>(emp: MatchEmployee, found: MatchCandidates<P>, domains: readonly string[], masked = false): Match<P> {
  const code = emp.employeeNumber;
  const noCode = (personId: string | null): MatchFinding[] => (code === null ? [{ kind: 'no_company_code_in_keka', personId }] : []);
  const takenBy = (person: P): boolean => found.byCode !== null && found.byCode.id !== person.id;

  /** Report only: who has no address on a company domain is here all the same, and cannot sign in until HR gives them one. */
  const noAddress = (address: string | null, personId: string | null): MatchFinding[] =>
    address !== null && !onCompanyDomain(address, domains) ? [{ kind: 'no_company_address', personId }] : [];

  const linked = found.byKekaId;
  if (linked !== null) {
    if (masked && linked.work_email.endsWith(`@${MASKED_DOMAIN}`)) return { action: 'linked', person: linked, fillCode: null, findings: [] };
    const findings = noCode(linked.id);
    const add = (kind: PilotKekaMismatchKind): void => void findings.push({ kind, personId: linked.id });
    let fillCode: string | null = null;
    if (code !== null && linked.employee_number !== code) {
      if (linked.employee_number !== null) add('company_code_differs');
      if (takenBy(linked)) add('company_code_taken');
      else if (linked.employee_number === null) fillCode = code;
    }
    if (emp.email !== null && linked.work_email !== emp.email) add('email_differs');
    // The address here is the one they sign in with, so it is the one that says.
    findings.push(...noAddress(linked.work_email, linked.id));
    return { action: 'linked', person: linked, fillCode, findings };
  }

  const mail = found.byEmail;
  if (mail !== null) {
    const held = (reason: 'email_linked_elsewhere' | 'email_matches_code_differs'): Match<P> => ({ action: 'held', reason, person: mail, findings: [{ kind: reason, personId: mail.id }] });
    if (mail.hr_system_id !== null) return held('email_linked_elsewhere');
    if (code !== null && mail.employee_number !== null && mail.employee_number !== code) return held('email_matches_code_differs');
    const findings = [...noCode(mail.id), ...noAddress(mail.work_email, mail.id)];
    const free = code !== null && mail.employee_number === null;
    if (free && takenBy(mail)) findings.push({ kind: 'company_code_taken', personId: mail.id });
    return { action: 'link', person: mail, fillCode: free && !takenBy(mail) ? code : null, findings };
  }

  if (code !== null && found.byCode !== null) {
    return { action: 'held', reason: 'code_matches_email_differs', person: found.byCode, findings: [{ kind: 'code_matches_email_differs', personId: found.byCode.id }] };
  }
  return { action: 'create', companyCode: code, findings: [...noCode(null), ...noAddress(emp.email, null)] };
}
