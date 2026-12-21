// The inbox's writes. Reading is never the reason a page fails, so opening an item marks it read without waiting and without a message.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { newIdempotencyKey } from '../../apiClient.ts';
import { PILOT_READS } from '../../shared/pilotKpis.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite } from '../../shared/write.ts';

const E = PILOT_NOTIFY_ENDPOINTS;

/** "Mark all read" (API-408): every pilot read is read again before the button stops being busy. */
export const useReadAll = () => useWrite((api, _: void, key) => api.request(E['API-408'], { idempotencyKey: key }).then((answer) => answer.data), { invalidates: PILOT_READS });

/**
 * Marks one item read (API-407) as its link opens. Best effort: the page the link goes to is the person's, so a failure is dropped (the item
 * stays unread, and the bell still counts it). Only the pilot's reads are marked stale: the page that opens reads its own afresh.
 */
export function useMarkRead(): (id: string) => void {
  const { api, queryClient } = useWorkspace();
  return (id) => {
    void api
      .request(E['API-407'], { params: { id }, idempotencyKey: newIdempotencyKey() })
      .then(() => queryClient.invalidateQueries({ queryKey: PILOT_READS[0] }))
      .catch(() => undefined);
  };
}
