// My team's chunk: the team dashboard (`/team`) and one person's page (`/team/<id>`). Each reads its API in its route's loader, so the page
// renders once, with its data, in rows of equal cards (the dashboard grid). The dashboard: the toolbar (who to show, the quarter), the four
// figures, the people beside what needs the manager, then the team's progress beside where its goals stand; a row opens the person in a
// drawer in the address, which leads on to their page.
import { Toolbar, cx } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { periodState } from '../../shared/period.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { AttentionCard } from './components/AttentionCard.tsx';
import { PeopleCard } from './components/PeopleCard.tsx';
import { PeriodControl } from './components/PeriodControl.tsx';
import { PersonDrawer } from './components/PersonDrawer.tsx';
import { ProgressCard } from './components/ProgressCard.tsx';
import { ShowFilter } from './components/ShowFilter.tsx';
import { StandingCard } from './components/StandingCard.tsx';
import { TeamKpis } from './components/TeamKpis.tsx';
import styles from './components/team.module.css';
import { TEAM } from './copy.ts';
import { attentionRows } from './model.ts';
import { teamHref } from './route.ts';

export { PersonPage } from './person/PersonPage.tsx';

const teamApi = getRouteApi('/signed-in/team');

export function TeamPage(): ReactNode {
  const { data: team, outOfDate } = teamApi.useLoaderData();
  const search = teamApi.useSearch();
  const navigate = useNavigate();
  const drawer = useSearchOverlay('person');

  if (team === null) {
    return (
      <Page title={TEAM.title} purpose={TEAM.purpose}>
        <PageError>{TEAM.failed}</PageError>
      </Page>
    );
  }
  // someone with no one below them has no figures to show: the header, and a line that says so
  if (team.people.length === 0) {
    return (
      <Page title={TEAM.title} purpose={TEAM.purpose}>
        {outOfDate ? <PageError variant="warning" /> : null}
        <PageEmpty title={TEAM.empty} placeholder={{ kind: 'rows' }} />
      </Page>
    );
  }

  const current = team.periods.current;
  const state = periodState(team.period.key, current);
  const quarter = TEAM.period.name(team.period.key);
  const go = (change: Partial<typeof search>): void => void navigate({ href: teamHref({ ...search, person: undefined, ...change }) });
  const member = team.people.find((m) => m.person.id === drawer.value);
  return (
    <Page title={TEAM.title} purpose={TEAM.purpose} meta={TEAM.meta(team.people.length)}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Toolbar
          className={cx(styles.toolbar)}
          aria-label={TEAM.toolbar}
          {...(search.show === undefined ? {} : { filtersSet: 1 })}
          end={
            <>
              <ShowFilter value={search.show} onChange={(show) => go({ show })} />
              <PeriodControl period={search.period ?? current} periods={team.periods.quarters} current={current} onChange={(period) => go({ period })} />
            </>
          }
        />
        <DashRow height="chart" columns="1-2">
          <AttentionCard rows={attentionRows(team.attention, undefined)} current={state === 'current'} />
          {/* the list is today's, so each row opens the person's page for the running quarter, where what it names is shown */}
          <PeopleCard people={team.people} search={search} today={team.today} />
        </DashRow>
        <TeamKpis data={team} />
        <DashRow height="panel" columns="2-1">
          <ProgressCard series={team.series} empty={TEAM.progress.empty(state, quarter)} />
          <StandingCard goals={team.goals} empty={TEAM.standing.empty(state, quarter)} info={TEAM.standing.info(state, quarter)} />
        </DashRow>
      </Dash>
      <PersonDrawer member={member} onOpenChange={drawer.onOpenChange} period={search.period} today={team.today} current={state === 'current'} />
    </Page>
  );
}
