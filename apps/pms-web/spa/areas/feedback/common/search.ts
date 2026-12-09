// The address's own words for the area: the tabs and the status filter. Small and eager, because the route's search
// validator and the page's frame both read them.
export type FeedbackTab = 'give' | 'about' | 'requested' | 'given';
export const TABS: readonly FeedbackTab[] = ['give', 'about', 'requested', 'given'];

export type RequestStatus = 'open' | 'closed' | 'released';

/** A tab from the address, or undefined for anything else. */
export const parseTab = (value: unknown): FeedbackTab | undefined => TABS.find((tab) => tab === value);

/** A status filter from the address: undefined means "all requests". */
export const parseStatus = (value: unknown): RequestStatus | undefined => (value === 'open' || value === 'closed' || value === 'released' ? value : undefined);

/** A tab's address, so a tab can be shared and Back returns to the one before. */
export const tabHref = (tab: FeedbackTab): string => `/feedback?tab=${tab}`;
