// Why a known person's sign-in was refused, in plain words for HR admins, by the server's reason (signin.ts).
import type { PilotSigninProblem } from '@pms/contracts/api';

export const SIGNIN_PROBLEM_WORDS: Readonly<Record<PilotSigninProblem, string>> = {
  // a reset does not help this one: the address here is fixed after the first sign-in, so Google's has to match it again
  email_mismatch: 'Their Google account now has a different address from the one here. Ask whoever runs your Google Workspace to change it back.',
  link_not_active: "Their sign-in isn't active. Reset their Google sign-in from their details.",
  identity_ambiguous: 'Someone signed in with their address from a different Google account. If it was them, reset their Google sign-in from their details.',
  link_missing: 'Their sign-in record is missing. Reset their Google sign-in from their details.',
};
