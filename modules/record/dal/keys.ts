// The request's key ring over D1's data_key rows (08 §12.3). Platform's D1 store isn't in its package exports yet,
// so this is the one file that reaches it by path; AG-02 is asked to export it from @pms/platform/crypto/content.
import { type ContentKeys, type KeyRing, keyRing } from '@pms/platform/crypto/content';
import type { Budget } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { d1DataKeyStore } from '../../../packages/platform/crypto/dal/data-key.ts';

/** `yearStartMonth` is the pinned Company settings' CFG-001: content seals under the key of its row's year. */
export function requestKeyRing(db: D1Database, budget: Budget, keys: ContentKeys, yearStartMonth: number, now: IsoInstant): KeyRing {
  return keyRing({ keys, store: d1DataKeyStore(db, budget), yearStartMonth, now: () => now });
}
