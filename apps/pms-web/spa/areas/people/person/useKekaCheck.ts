// What Keka and the PMS disagree on about one person (API-415), for an HR admin in the pilot. Everyone else's read is never made.
import { useQuery } from '@tanstack/react-query';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';
import { pilotKekaMismatchesQuery } from '../queries.ts';

/**
 * The value of the person's "Keka check" row: their open mismatches in words, or that nothing differs. Null while it is read; undefined
 * where there is no row (the viewer is not an admin, or this is not the pilot). The row is there for every person an admin opens, so the
 * details never gain a line after they are drawn (the skeleton has it too).
 */
export function useKekaCheck(personId: string, isAdmin: boolean): string | null | undefined {
  const { api } = useWorkspace();
  const shown = PRODUCT === 'pilot' && isAdmin;
  const read = useQuery({ ...pilotKekaMismatchesQuery(api), enabled: shown, retry: false });
  if (!shown) return undefined;
  if (read.data === undefined) return read.isError ? PEOPLE.details.kekaFailed : null;
  const words = read.data.items.filter((item) => item.personId === personId).map((item) => KEKA_MISMATCH_WORDS[item.kind]);
  return words.length === 0 ? PEOPLE.details.kekaNone : words.join(' ');
}
