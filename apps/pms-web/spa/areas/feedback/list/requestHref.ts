import type { FeedbackTab, RequestStatus } from '../common/search.ts';

/** A request's address on this page: the tab and filter stay, so Back from the drawer lands where the person was. */
export const requestHref = (tab: FeedbackTab, id: string, status?: RequestStatus): string => `/feedback?tab=${tab}${status ? `&status=${status}` : ''}&request=${id}`;
