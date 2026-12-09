import type { WsInsightsOverview } from '@pms/contracts/api';
import type { InsightsSearch } from '../../search.ts';

/** What every part of the overview takes: the answer, or null while it loads (the part then draws its loading boxes). */
export interface OverviewProps {
  overview: WsInsightsOverview | null;
  search: InsightsSearch;
}
