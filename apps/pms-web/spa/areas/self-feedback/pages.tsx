// Self feedback (`/self-feedback`): what I have been asked for and what I have given, and for a manager a second tab with what the team has said.
import { Button, type TabItem, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { DetailDrawer } from './components/DetailDrawer.tsx';
import { FormDrawer } from './components/FormDrawer.tsx';
import { MineTab } from './components/MineTab.tsx';
import { TeamTab } from './components/TeamTab.tsx';
import { SELF_FEEDBACK as COPY } from './copy.ts';
import { type SelfFeedbackTab, tabHref } from './search.ts';

const api = getRouteApi('/signed-in/self-feedback');

export function SelfFeedbackPage(): ReactNode {
  const { data, outOfDate } = api.useLoaderData();
  const search = api.useSearch();
  const { session } = useWorkspace();
  const form = useSearchOverlay('form');
  const viewOnly = useViewOnly();
  const manager = session.capabilities.includes('workspace.manager');
  const selected: SelfFeedbackTab = manager && search.tab === 'team' ? 'team' : 'mine';
  const tabs: TabItem[] = (['mine', ...(manager ? ['team'] : [])] as SelfFeedbackTab[]).map((tab) => ({ id: tab, label: COPY.tabs[tab], href: tabHref(tab) }));

  if (data === null) {
    return (
      <Page title={COPY.title} purpose={COPY.purpose}>
        <PageError>{COPY.failed}</PageError>
      </Page>
    );
  }
  // with a request open the card's Answer is the main action; otherwise it is Give self feedback
  const give =
    data.open === null ? (
      <Button variant="primary" data-tour="self-feedback.primary" {...viewOnlyProps(viewOnly)} onPress={() => form.open('give')}>
        {COPY.actions.give}
      </Button>
    ) : undefined;
  return (
    <Page title={COPY.title} purpose={selected === 'team' ? COPY.purposeTeam : COPY.purpose} actions={give}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {manager ? (
        <Tabs tour="self-feedback.views" aria-label={COPY.tabs.label} tabs={tabs} selectedKey={selected}>
          {() => (selected === 'team' ? <TeamTab /> : <MineTab open={data.open} items={data.items} />)}
        </Tabs>
      ) : (
        <MineTab open={data.open} items={data.items} />
      )}
      <FormDrawer open={data.open} questions={data.questions} />
      <DetailDrawer items={data.items} />
    </Page>
  );
}
