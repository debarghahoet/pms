// Is the API up? The health check (API-006, public, cached 30 s by the Worker) answers before sign-in and after a
// failure, and the client reports its outcome to the system store like any call: an answer ends the network notice
// and the maintenance page (11 §11.7).
import { HEALTH_ENDPOINTS } from '@pms/contracts/api';
import { ApiError, type ApiClient } from '../apiClient.ts';

/** `up` when the Worker answered as the API, whatever the body; paused and locked are 09 §4.1's outcomes. */
export type ServiceState = 'up' | 'paused' | 'locked' | 'unreachable';

export async function checkService(api: ApiClient): Promise<ServiceState> {
  try {
    await api.request(HEALTH_ENDPOINTS['API-006']);
    return 'up';
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.kind === 'paused') return 'paused';
    if (error.kind === 'maintenance') return 'locked';
    if (error.kind === 'unreachable') return 'unreachable';
    // It answered (a body the contract doesn't know yet, or another error): not a reason to stop sign-in.
    return 'up';
  }
}
