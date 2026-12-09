// The check-in screens' reads and what they keep (08 §2.6, D98): in memory only, and fetched when the person arrives
// on a page, because each record read is audited (API-014, LL-27). A write that answers with the record puts it
// where the next page reads it, so arriving there spends no second read.
import type { AcknowledgeBody, AmendBody, DraftBody } from '@pms/contracts/api';
import { RECORD_ENDPOINTS, type RecordFull } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { type ApiClient, newIdempotencyKey } from '../../apiClient.ts';

export const CHECKIN_KEYS = {
  record: (recordId: string) => ['checkins', 'record', recordId] as const,
  version: (recordId: string, seq: number) => ['checkins', 'record', recordId, 'version', seq] as const,
  /** Set by a write that answered with the record: the next arrival reads it from memory. */
  written: (recordId: string) => ['checkins', 'written', recordId] as const,
};

/**
 * API-012 (B-03): starts a pending assignment and answers its draft, with the form, the carried items and `visibleTo`.
 * It starts an assignment once: a started one answers 409 CONFLICT_STATE `not_startable`, so a draft is reopened by
 * its record's id. One key per arrival (08 §7.1), so a repeat by the person is a new start the API refuses.
 */
export async function startCheckin(api: ApiClient, assignmentId: string): Promise<RecordFull> {
  const { data } = await api.request(RECORD_ENDPOINTS['API-012'], {
    params: { id: assignmentId },
    body: {},
    idempotencyKey: newIdempotencyKey(),
  });
  return data;
}

/** API-014: the record through the view the policy chose (`full` or `metadata`, LL-28). */
export function recordQuery(api: ApiClient, recordId: string) {
  return queryOptions({
    queryKey: CHECKIN_KEYS.record(recordId),
    queryFn: async ({ signal }) => (await api.request(RECORD_ENDPOINTS['API-014'], { params: { id: recordId }, signal })).data,
    staleTime: Infinity,
  });
}

/** API-020: one earlier version (SCR-05's `?v=`). */
export function versionQuery(api: ApiClient, recordId: string, seq: number) {
  return queryOptions({
    queryKey: CHECKIN_KEYS.version(recordId, seq),
    queryFn: async ({ signal }) =>
      (await api.request(RECORD_ENDPOINTS['API-020'], { params: { id: recordId, seq: String(seq) }, signal })).data,
    staleTime: Infinity,
  });
}

/** What a route's loader is told about why it runs: arriving, staying (only the search changed), or a preload. */
export type LoadCause = 'enter' | 'stay' | 'preload';

/**
 * The record page's load: a fresh API-014 on each arrival, so a draft's version is the one to write against, unless a
 * write has just answered with the record; staying on the page (another version) reuses what this visit read.
 */
export function arriveAtRecord(queryClient: QueryClient, api: ApiClient, recordId: string, cause: LoadCause) {
  const options = recordQuery(api, recordId);
  const written = queryClient.getQueryData(CHECKIN_KEYS.written(recordId)) === true;
  queryClient.removeQueries({ queryKey: CHECKIN_KEYS.written(recordId), exact: true });
  if (cause === 'enter' && !written) queryClient.removeQueries({ queryKey: options.queryKey, exact: true });
  return queryClient.ensureQueryData(options);
}

/** A write's answer (start, amend) for the record page the person goes to next, so arriving there reads nothing. */
export function showNext(queryClient: QueryClient, record: RecordFull): void {
  queryClient.setQueryData(CHECKIN_KEYS.record(record.id), record);
  queryClient.setQueryData(CHECKIN_KEYS.written(record.id), true);
}

// The writes. Each is one request; what a page does with the answer (the cache, the screen, a refusal) is its own.

/** API-014 read directly, for a page that must see the record now (a stale draft's other version), not through the cache. */
export async function readRecord(api: ApiClient, recordId: string) {
  return (await api.request(RECORD_ENDPOINTS['API-014'], { params: { id: recordId } })).data;
}

/** API-015: the draft, saved with If-Match from the version the last answer gave (08 §7.1). No key: a save is repeatable. */
export async function saveDraft(api: ApiClient, recordId: string, body: z.input<typeof DraftBody>, ifMatch: number) {
  return (await api.request(RECORD_ENDPOINTS['API-015'], { params: { id: recordId }, body, ifMatch })).data;
}

/** API-017: shares the draft; the answer is the record, as the subject will read it. */
export async function submitDraft(api: ApiClient, recordId: string, body: z.input<typeof DraftBody>, ifMatch: number): Promise<RecordFull> {
  const { data } = await api.request(RECORD_ENDPOINTS['API-017'], { params: { id: recordId }, body, ifMatch, idempotencyKey: newIdempotencyKey() });
  return data;
}

/** API-016: deletes the draft; the assignment stays in the author's tasks. */
export async function discardDraft(api: ApiClient, recordId: string): Promise<void> {
  await api.request(RECORD_ENDPOINTS['API-016'], { params: { id: recordId }, idempotencyKey: newIdempotencyKey() });
}

/** API-018: a new version of a shared record, with a reason (BR-32); the answer is the record. */
export async function amendRecord(api: ApiClient, recordId: string, body: z.input<typeof AmendBody>): Promise<RecordFull> {
  const { data } = await api.request(RECORD_ENDPOINTS['API-018'], { params: { id: recordId }, body, idempotencyKey: newIdempotencyKey() });
  return data;
}

/** API-019: the subject's acknowledgement ("seen, not agreed", BR-34), with an optional note; the answer is the record. */
export async function acknowledgeRecord(api: ApiClient, recordId: string, body: z.input<typeof AcknowledgeBody>): Promise<RecordFull> {
  const { data } = await api.request(RECORD_ENDPOINTS['API-019'], { params: { id: recordId }, body, idempotencyKey: newIdempotencyKey() });
  return data;
}
