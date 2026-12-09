// What the tours remember, in the person's preferences (API-345, API-346): one key per tour, holding the version
// they were shown and whether the person finished it or dismissed it. Read once a page load; a record is written
// when a tour ends, and a failed write is silent (the shell already says so if the network is down).
import { WS_PREFS_ENDPOINTS } from '@pms/contracts/api';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { type ApiClient, newIdempotencyKey } from '../../apiClient.ts';
import type { TourDef } from './tours.ts';

export const TourRecord = z.strictObject({ version: z.int().min(1), outcome: z.enum(['finished', 'dismissed']) });
export type TourRecord = z.infer<typeof TourRecord>;

export const tourPrefsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['tour', 'prefs'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_PREFS_ENDPOINTS['API-345'], { signal })).data.prefs,
    staleTime: Infinity,
  });

/** A stored value as a record, or null for none or one that does not read (a person is then offered the tour). */
export function recordOf(value: unknown): TourRecord | null {
  const parsed = TourRecord.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Whether the record covers the tour as it is now: a record of an older version does not. */
export const covers = (record: TourRecord | null, tour: TourDef): record is TourRecord => record !== null && record.version >= tour.version;

export function saveRecord(api: ApiClient, tour: TourDef, outcome: TourRecord['outcome']): Promise<unknown> {
  const body = { key: tour.prefKey, value: { version: tour.version, outcome } satisfies TourRecord };
  return api.request(WS_PREFS_ENDPOINTS['API-346'], { body, idempotencyKey: newIdempotencyKey() });
}
