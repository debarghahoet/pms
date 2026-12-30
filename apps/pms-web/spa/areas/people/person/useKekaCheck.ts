// What Keka and the PMS disagree on about one person (API-415), for an HR admin in the pilot. Everyone else's read is never made.
import { useQuery } from '@tanstack/react-query';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';
import { pilotKekaMismatchesQuery } from '../queries.ts';

/** The person's open mismatches in words; none for a viewer who is not an admin. */
export function useKekaCheck(personId: string, isAdmin: boolean): readonly string[] {
  const { api } = useWorkspace();
  const read = useQuery({ ...pilotKekaMismatchesQuery(api), enabled: PRODUCT === 'pilot' && isAdmin, retry: false });
  return isAdmin ? (read.data?.items.filter((item) => item.personId === personId && item.kind !== 'no_company_address').map((item) => KEKA_MISMATCH_WORDS[item.kind]) ?? []) : [];
}
