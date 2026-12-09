// The selected tab's panel: one of the four lists.
import type { WsFeedbackOverview } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import type { FeedbackTab } from '../common/search.ts';
import { AboutList } from './AboutList.tsx';
import { GivenList } from './GivenList.tsx';
import { GiveList } from './GiveList.tsx';
import { RequestedList } from './RequestedList.tsx';

export function TabPanel({ tab, overview }: { tab: FeedbackTab; overview: WsFeedbackOverview }): ReactNode {
  // keyed by tab, so a switch lands as a new region (the kit's rise runs once, when the list is added)
  return (
    <div key={tab} className="motion-rise">
      {tab === 'give' ? <GiveList rows={overview.toGive} /> : null}
      {tab === 'about' ? <AboutList rows={overview.aboutMe} /> : null}
      {tab === 'requested' ? <RequestedList rows={overview.requested} /> : null}
      {tab === 'given' ? <GivenList rows={overview.given} /> : null}
    </div>
  );
}
