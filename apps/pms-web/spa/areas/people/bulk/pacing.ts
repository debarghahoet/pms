// How a file of people is sent without tripping the request limit. Every request of a run counts against the session's
// rate limit (120 a minute, shared with the rest of the page), and a file of 500 people is up to 1,000 requests. So the run
// keeps to `BULK_REQUESTS_PER_MINUTE` in any minute, which leaves the page its own reads, and a request the limit still
// turns away (it never reached the handler, so it changed nothing) waits and goes again, up to `BULK_RETRIES` times.
import { ApiError } from '../../../apiClient.ts';

export const BULK_REQUESTS_PER_MINUTE = 100;
export const BULK_RETRY_WAIT_MS = 10_000;
export const BULK_RETRIES = 6;
const MINUTE_MS = 60_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A request the rate limit turned away: its own JSON error, not the paused page a system failure is. */
export const rateLimited = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && error.code === 'RATE_LIMITED';

/** A failure of reaching the server at all (no answer, a pause, a read-only deploy): the run cannot go on. */
export const unreachable = (error: unknown): boolean => error instanceof ApiError && error.kind !== 'rejected' && error.kind !== 'contract';

export interface PacerOptions {
  /** False once the person has left: the run stops waiting and stops retrying. */
  alive: () => boolean;
  /** Whether the run is pausing for the limit, so the screen can say so. */
  onWaiting: (waiting: boolean) => void;
}

/** Sends one request, once the minute has room, and again after a wait if the limit still refuses it. */
export function createPacer({ alive, onWaiting }: PacerOptions): <T>(send: () => Promise<T>) => Promise<T> {
  let sentAt: number[] = []; // when each request of the run went out, for the minute's count
  return async <T>(send: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt += 1) {
      for (;;) {
        const now = Date.now();
        sentAt = sentAt.filter((at) => now - at < MINUTE_MS);
        const oldest = sentAt[0];
        if (sentAt.length < BULK_REQUESTS_PER_MINUTE || oldest === undefined) break;
        if (alive()) onWaiting(true);
        await sleep(oldest + MINUTE_MS - now + 50);
      }
      if (alive()) onWaiting(false);
      sentAt.push(Date.now());
      try {
        return await send();
      } catch (error) {
        if (!rateLimited(error) || attempt >= BULK_RETRIES || !alive()) throw error;
        onWaiting(true);
        await sleep(BULK_RETRY_WAIT_MS);
      }
    }
  };
}
