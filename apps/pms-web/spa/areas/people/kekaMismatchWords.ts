// What differs between a Keka record and the person here, in plain words, by the server's kind (keka-match.ts). On its own, with no
// imports from the copy, so that both the copy (the check's rows and the update log) and tree/kekaWords.ts can use it.
import type { PilotKekaMismatchKind } from '@pms/contracts/api';

export const KEKA_MISMATCH_WORDS: Readonly<Record<PilotKekaMismatchKind, string>> = {
  company_code_differs: 'Their company code in Keka is different from the one here.',
  company_code_taken: 'Someone else here already has their Keka company code.',
  email_differs: 'Their work email in Keka is different. Sign-in keeps the one here.',
  email_matches_code_differs: "Their work email matches, but the company code doesn't, so nothing was linked.",
  code_matches_email_differs: 'Their company code belongs to someone with a different work email, so nothing was linked or added.',
  email_linked_elsewhere: 'Their work email belongs to someone linked to another Keka record.',
  email_domain_not_allowed: "Their work email isn't in a domain that can sign in here.",
  no_company_code_in_keka: 'Keka has no company code for them.',
  no_company_address: "They have no company address, so they can't sign in yet.",
};
