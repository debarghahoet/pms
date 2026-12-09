// Home's chunk: the dashboard. It reads API-330 (and, beside it, the check-in tasks of API-007) in its route's loader, so
// the page renders once, with its data, and composes named sections. Top to bottom: what needs the person (rule 1), the
// getting-started list while it has something to teach, then the period's figures and cards. The period is in the
// address (rule 12). Every figure is a link to the records behind it (rule 11).
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { AttentionSection } from './components/attention/AttentionSection.tsx';
import { GettingStartedSection } from './components/checklist/GettingStartedSection.tsx';
import { NavButton } from './components/NavButton.tsx';
import { PeriodPanel } from './components/period/PeriodPanel.tsx';
import { PeriodTabs } from './components/period/PeriodTabs.tsx';
import { HOME_PAGE } from './copy.ts';
import { attentionRows, firstName, primaryOf } from './model.ts';
import { periodOf } from './route.ts';

const homeApi = getRouteApi('/signed-in/home');
const H = HOME_PAGE;

export function HomePage(): ReactNode {
  const { home, tasks } = homeApi.useLoaderData();
  const search = homeApi.useSearch();
  const viewOnly = useViewOnly();
  const data = home.data;

  if (data === null) {
    return (
      <Page title={H.title}>
        <PageError>{H.failed}</PageError>
      </Page>
    );
  }

  const primary = primaryOf(data);
  return (
    <Page
      title={H.title}
      meta={`${H.greeting[data.greeting](firstName(data.me.displayName))} ${H.tagline}`}
      actions={
        <NavButton variant="primary" data-tour="home.primary" href={viewOnly ? '/goals' : primary.href}>
          {viewOnly ? H.primary.openGoals : H.primary[primary.action]}
        </NavButton>
      }
    >
      {home.outOfDate ? <PageError variant="warning" /> : null}
      <AttentionSection rows={attentionRows(data.attention, tasks, data.today)} />
      <GettingStartedSection checklists={data.checklists} viewOnly={viewOnly} />
      <div data-tour="home.views">
        <PeriodTabs period={periodOf(search)}>
          <PeriodPanel data={data} viewOnly={viewOnly} />
        </PeriodTabs>
      </div>
    </Page>
  );
}
