// My team's chunk: the team dashboard (`/team`) and one person's page (`/team/<id>`). Each reads its API in its route's loader, so the page
// renders once, with its data, in rows of equal cards (the dashboard grid). The dashboard: the toolbar (who to show, the quarter), the four
// figures, the people beside what needs the manager, then the team's progress beside where its goals stand; a row opens the person in a
// drawer in the address, which leads on to their page.
import { FilterSelect, Toolbar, cx } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { AttentionCard } from './components/AttentionCard.tsx';
import { PeopleCard } from './components/PeopleCard.tsx';
import { PeriodControl } from './components/PeriodControl.tsx';
import { PersonDrawer } from './components/PersonDrawer.tsx';
import { ProgressCard } from './components/ProgressCard.tsx';
import { StandingCard } from './components/StandingCard.tsx';
import { TeamKpis } from './components/TeamKpis.tsx';
import styles from './components/team.module.css';
import { TEAM } from './copy.ts';
import { attentionRows } from './model.ts';
import { teamHref, type TeamShow } from './route.ts';

export { PersonPage } from './person/PersonPage.tsx';

const teamApi = getRouteApi('/signed-in/team');

const SHOW_OPTIONS = [
  { id: 'direct', name: TEAM.filter.direct },
  { id: 'attention', name: TEAM.filter.attention },
] as const;

export function TeamPage(): ReactNode {
  const { data: team, outOfDate } = teamApi.useLoaderData();
  const search = teamApi.useSearch();
  const navigate = useNavigate();
  const drawer = useSearchOverlay('person');

  if (team === null) {
    return (
      <Page title={TEAM.title}>
        <PageError>{TEAM.failed}</PageError>
      </Page>
    );
  }
  // someone with no one below them has no figures to show: the header, and a line that says so
  if (team.people.length === 0) {
    return (
      <Page title={TEAM.title}>
        {outOfDate ? <PageError variant="warning" /> : null}
        <PageEmpty title={TEAM.empty.title}>{TEAM.empty.body}</PageEmpty>
      </Page>
    );
  }

  const current = team.periods.current;
  const go = (change: Partial<typeof search>): void => void navigate({ href: teamHref({ ...search, person: undefined, ...change }) });
  const member = team.people.find((m) => m.person.id === drawer.value);
  return (
    <Page title={TEAM.title} meta={TEAM.meta(team.people.length)}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Toolbar
          className={cx(styles.toolbar)}
          aria-label={TEAM.toolbar}
          start={
            <FilterSelect
              label={TEAM.filter.label}
              allLabel={TEAM.filter.everyone}
              options={SHOW_OPTIONS}
              value={search.show}
              onChange={(id) => go({ show: id === 'direct' || id === 'attention' ? (id as TeamShow) : undefined })}
              labels={{ search: TEAM.filter.search, noMatches: TEAM.filter.noMatches }}
            />
          }
          end={<PeriodControl period={search.period ?? current} periods={team.periods.quarters} current={current} onChange={(period) => go({ period })} />}
        />
        <TeamKpis data={team} />
        <DashRow height="chart" columns="2-1">
          <PeopleCard people={team.people} search={search} today={team.today} />
          <AttentionCard rows={attentionRows(team.attention, search.period)} />
        </DashRow>
        <DashRow height="panel" columns="2-1">
          <ProgressCard series={team.series} />
          <StandingCard goals={team.goals} />
        </DashRow>
      </Dash>
      <PersonDrawer member={member} onOpenChange={drawer.onOpenChange} period={search.period} today={team.today} />
    </Page>
  );
}
