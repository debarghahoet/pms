// Why a known person's sign-in was refused, in plain words for HR admins, by the server's reason (signin.ts).
import type { PilotSigninProblem } from '@pms/contracts/api';

export const SIGNIN_PROBLEM_WORDS: Readonly<Record<PilotSigninProblem, string>> = {
  email_mismatch: 'Their Google account now has a different address from the one here.',
  link_not_active: "Their sign-in isn't active.",
  identity_ambiguous: 'Someone signed in with their address from a different Google account.',
  link_missing: 'Their sign-in record is missing.',
};
