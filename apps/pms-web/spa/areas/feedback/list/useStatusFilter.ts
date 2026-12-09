import { feedbackApi } from './route.ts';
import { parseStatus, type RequestStatus } from '../common/search.ts';

/** The status filter in the address, and the way to change it (which also closes a request's drawer). */
export function useStatusFilter(): { status: RequestStatus | undefined; setStatus: (key: string) => void } {
  const navigate = feedbackApi.useNavigate();
  const { status } = feedbackApi.useSearch();
  const setStatus = (key: string): void => void navigate({ search: (prev) => ({ ...prev, status: parseStatus(key), request: undefined }) });
  return { status, setStatus };
}
