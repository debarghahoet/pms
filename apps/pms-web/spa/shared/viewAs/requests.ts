// The two writes admin view-as makes (API-347, API-348), apart from the dialog and the bar that press them.
import { WS_VIEWAS_ENDPOINTS } from '@pms/contracts/api';
import { type ApiClient, newIdempotencyKey } from '../../apiClient.ts';
import { VIEW_AS } from './copy.ts';
import { viewAsNavigation } from './navigation.ts';

/** Starts a viewing as `personId`, then loads the app again at Home: from there on every read is the viewed person's. */
export async function startViewing(api: ApiClient, personId: string, reason: string): Promise<void> {
  await api.request(WS_VIEWAS_ENDPOINTS['API-347'], { body: { personId, reason: reason.trim() }, idempotencyKey: newIdempotencyKey() });
  viewAsNavigation.go(VIEW_AS.startPath);
}

/** Ends the viewing, then loads the people page afresh: the admin is themselves again. */
export async function stopViewing(api: ApiClient): Promise<void> {
  await api.request(WS_VIEWAS_ENDPOINTS['API-348'], { idempotencyKey: newIdempotencyKey() });
  viewAsNavigation.go(VIEW_AS.exitPath);
}
