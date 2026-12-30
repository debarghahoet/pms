// A person's refused sign-ins (API-416), for an HR admin in the pilot. Everyone else's read is never made.
import { useQuery } from '@tanstack/react-query';
import { formatDate, istDateOf } from '../../../format.ts';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { pilotSigninAttentionQuery } from '../queries.ts';
import { SIGNIN_PROBLEM_WORDS } from '../signInWords.ts';

/** Whether the list read with the People page has them as unable to sign in: known before their own read arrives. */
export function useCannotSignIn(personId: string, isAdmin: boolean): boolean {
  const { api } = useWorkspace();
  const read = useQuery({ ...pilotSigninAttentionQuery(api), enabled: PRODUCT === 'pilot' && isAdmin, retry: false });
  return isAdmin && (read.data?.cannotSignIn.some((p) => p.personId === personId) ?? false);
}

/** The person's open sign-in problems in words; none for a viewer who is not an admin. */
export function useSignInProblems(personId: string, isAdmin: boolean): readonly string[] {
  const { api } = useWorkspace();
  const read = useQuery({ ...pilotSigninAttentionQuery(api), enabled: PRODUCT === 'pilot' && isAdmin, retry: false });
  if (!isAdmin) return [];
  return read.data?.problems.filter((p) => p.personId === personId).map((p) => PEOPLE.details.problemOn(SIGNIN_PROBLEM_WORDS[p.reason], formatDate(istDateOf(p.at)))) ?? [];
}
