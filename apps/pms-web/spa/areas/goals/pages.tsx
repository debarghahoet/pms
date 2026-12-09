// The goals area's chunk. One page, `/goals`, with a tab for each view (My goals, Drafts, Team, Department, Company and
// the alignment tree), a quarter and a status filter, the headline figures, and a goal's details in a drawer tied to
// `?objective=` (the new-goal drawer is `?new=`). The data comes with the route (its loader), so the page renders once,
// with it; the drawer reads the one goal it shows. The page only composes: each part is in ./list, ./detail or ./forms.
import type { WsOkrLevel } from '@pms/contracts/api';
import { Button, Tabs } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, Suspense, useEffect } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { GOALS, type GoalsView } from './copy.ts';
import { CreateDrawer, ObjectiveDrawer, preloadOverlays } from './lazy.ts';
import { ViewBody } from './list/ViewBody.tsx';
import { canApprove, goalsHref } from './model.ts';
import { tabsFor } from './tabs.ts';

const goalsApi = getRouteApi('/signed-in/goals');

const LEVELS: readonly WsOkrLevel[] = ['company', 'department', 'individual'];

export function GoalsPage(): ReactNode {
  const { list, context, approvals } = goalsApi.useLoaderData();
  const search = goalsApi.useSearch();
  const navigate = useNavigate();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('objective');
  const creating = useSearchOverlay('new');
  const manager = canApprove(session.capabilities);
  const view = search.view ?? 'mine';
  // the drawers' code is fetched once the page is up, so the first press on a row opens one at once
  useEffect(() => preloadOverlays(), []);

  if (list.data === null) {
    return (
      <Page title={GOALS.title}>
        <PageError>{GOALS.failed}</PageError>
      </Page>
    );
  }
  const data = list.data;
  const shownTitle = [...data.items, ...(approvals?.data?.items ?? [])].find((item) => item.id === details.value)?.title;
  const newLevel = LEVELS.find((level) => level === creating.value);

  return (
    <Page
      title={GOALS.title}
      actions={
        <Button variant="primary" data-tour="goals.primary" onPress={() => creating.open('individual')} {...viewOnlyProps(viewOnly)}>
          {GOALS.newGoal}
        </Button>
      }
    >
      {list.outOfDate || context.outOfDate || approvals?.outOfDate === true ? <PageError variant="warning" /> : null}
      <div data-tour="goals.views">
        <Tabs
          aria-label={GOALS.tabs.label}
          tabs={tabsFor(manager || view === 'team')}
          selectedKey={view}
          onSelectionChange={(key) => void navigate({ href: goalsHref(search, { view: key as GoalsView, objective: undefined, new: undefined, parent: undefined }) })}
        >
          <ViewBody view={view} search={search} data={data} context={context.data} approvals={approvals?.data} manager={manager} onCreate={creating.open} />
        </Tabs>
      </div>
      <Suspense fallback={null}>
        <ObjectiveDrawer
          id={newLevel === undefined ? details.value : undefined}
          listTitle={shownTitle}
          onOpenChange={details.onOpenChange}
          onAlign={(parentId, level) => void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, objective: undefined, new: level, parent: parentId }) })}
          onHop={(goalId) => void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, objective: goalId }), replace: true })}
        />
        <CreateDrawer level={newLevel} parentId={search.parent} period={data.periodKey} context={context.data} onOpenChange={creating.onOpenChange} />
      </Suspense>
    </Page>
  );
}
