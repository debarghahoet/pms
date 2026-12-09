// The two tabs of the page, in the order they show. Shared by the page and its skeleton, so both draw the same tab row.
import { INSIGHTS } from './copy.ts';

export const INSIGHTS_TABS = [
  { id: 'overview', label: INSIGHTS.tabs.overview },
  { id: 'people', label: INSIGHTS.tabs.people },
] as const;
