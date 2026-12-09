// The request's key ring over D1's data_key rows (08 §12.3), the same keys the check-in routes use. Platform's D1
// store isn't in its package exports, so, like modules/record/dal/keys.ts, this one file reaches it by path.
import { type ContentKeys, type KeyRing, keyRing } from '@pms/platform/crypto/content';
import type { Budget } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { d1DataKeyStore } from '../../../../packages/platform/crypto/dal/data-key.ts';

/**
 * The first month of the year a data key covers. The check-in routes read it from Company settings, which an empty
 * database doesn't have, so the workspace fixes it: April, the financial year. It only decides which year's key
 * seals new content; opening reads the key's id from the envelope.
 */
export const WS_YEAR_START_MONTH = 4;

export function workspaceKeyRing(db: D1Database, budget: Budget, keys: ContentKeys, now: IsoInstant): KeyRing {
  return keyRing({ keys, store: d1DataKeyStore(db, budget), yearStartMonth: WS_YEAR_START_MONTH, now: () => now });
}
