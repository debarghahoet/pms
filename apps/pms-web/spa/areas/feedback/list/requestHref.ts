import type { FeedbackTab, RequestStatus } from '../common/search.ts';

/** A request's address on this page: the tab and filter stay, so Back from the drawer lands where the person was. */
export const requestHref = (tab: FeedbackTab, id: string, status?: RequestStatus): string => `/feedback?tab=${tab}${status ? `&status=${status}` : ''}&request=${id}`;

/** The response drawer's address on To give, so Back from it lands where the person was. */
export const respondHref = (id: string): string => `/feedback?tab=give&respond=${id}`;
