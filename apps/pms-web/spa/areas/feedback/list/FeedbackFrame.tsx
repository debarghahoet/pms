// The feedback page's frame, shared by the page and its skeleton so both have the same boxes: the header with its
// actions, the few figures that matter, and the tabs. In the eager bundle (../skeleton.tsx imports it), so it holds
// only the frame: the lists, the drawers and their code load with the page.
import { type TabItem, Tabs } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page } from '../../../shared/layout.tsx';
import { type FeedbackTab, tabHref, TABS } from '../common/search.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';
import { FigureTiles } from './FigureTiles.tsx';
import type { Figures } from './figures.ts';
import { HeaderActions } from './HeaderActions.tsx';
import { feedbackApi } from './route.ts';

export interface FeedbackFrameProps {
  /** Null while the lists load: the same boxes with bars where the figures will be. */
  figures: Figures | null;
  /** Above the figures: a warning that the lists may be out of date. */
  notice?: ReactNode;
  /** The selected tab's panel. */
  panel: (tab: FeedbackTab) => ReactNode;
  /** Page-level overlays, rendered after the tabs. */
  children?: ReactNode;
}

export function FeedbackFrame({ figures, notice, panel, children }: FeedbackFrameProps): ReactNode {
  const { manager } = useFeedbackRoles();
  const search = feedbackApi.useSearch();
  const visible = TABS.filter((tab) => tab !== 'requested' || manager);
  const selected = visible.find((tab) => tab === search.tab) ?? 'give';
  const tabs: TabItem[] = visible.map((tab) => ({ id: tab, label: FEEDBACK.tabs[tab], count: figures === null ? null : figures.counts[tab], href: tabHref(tab) }));
  return (
    <Page title={FEEDBACK.title} actions={<HeaderActions />} busy={figures === null}>
      {notice}
      <FigureTiles figures={figures} manager={manager} />
      <div data-tour="feedback.views">
        <Tabs aria-label={FEEDBACK.tabs.label} tabs={tabs} selectedKey={selected}>
          {() => <div data-tour="feedback.list">{panel(selected)}</div>}
        </Tabs>
      </div>
      {children}
    </Page>
  );
}
