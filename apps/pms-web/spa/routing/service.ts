// Is the API up? The health check (API-006, public, cached 30 s by the Worker) answers before sign-in and after a
// failure, and the client reports its outcome to the system store like any call: an answer ends the network notice
// and the maintenance page (11 §11.7).
import { HEALTH_ENDPOINTS } from '@pms/contracts/api';
import { ApiError, type ApiClient } from '../apiClient.ts';

/** `up` when the Worker answered as the API; paused and locked are 09 §4.1's outcomes. */
export type ServiceState = 'up' | 'paused' | 'locked' | 'unreachable';

/** The day's quota is used up at 100 % (08 §7.3 API-006 `quotaPct`; JOB-24 warns at 80). */
export const QUOTA_EXHAUSTED_PCT = 100;

/**
 * 08 doesn't say how `/healthz` shows a pause: as QUOTA_EXHAUSTED, or as a 200 whose `quotaPct` has reached 100.
 * Both read as paused here *(proposal; AG-04 to confirm)*, so the sign-in page sends nobody to the identity provider
 * only to fail (09 §3.10). A lock reads as MAINTENANCE. A body the contract doesn't know yet is still an answer.
 */
export async function checkService(api: ApiClient): Promise<ServiceState> {
  try {
    const { data } = await api.request(HEALTH_ENDPOINTS['API-006']);
    return data.quotaPct >= QUOTA_EXHAUSTED_PCT ? 'paused' : 'up';
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.kind === 'paused') return 'paused';
    if (error.kind === 'maintenance') return 'locked';
    if (error.kind === 'unreachable') return 'unreachable';
    return 'up'; // it answered: a body the contract doesn't know yet, or another error, is no reason to stop sign-in
  }
}
