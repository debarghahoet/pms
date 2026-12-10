// Home's chunk: the dashboard. It reads API-330 (and, beside it, the check-in tasks of API-007) in its route's loader, so
// the page renders once, with its data, in rows of equal cards (the dashboard grid): the figures, then the progress chart beside
// what needs the person, then the cycle, the months and what is next. The getting-started card (folded once anything is
// ticked) and a manager's and an admin's blocks follow. The period is in the address (rule 12). Every figure is a link to the
// records behind it (rule 11).
import { getRouteApi } from '@tanstack/react-router';
import { Icon, Toolbar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { CheckinOverlays } from '../../shared/CheckinOverlays.tsx';
import { Page, PageError } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { shortDay } from '../_kit/dates.ts';
import { GettingStartedSection } from './components/checklist/GettingStartedSection.tsx';
import { NavButton } from './components/NavButton.tsx';
import { PeriodControl } from './components/period/PeriodControl.tsx';
import { AttentionCard } from './components/panels/AttentionCard.tsx';
import { GoalProgressCard } from './components/panels/GoalProgressCard.tsx';
import { HomeKpis } from './components/panels/HomeKpis.tsx';
import { ReviewCycleCard } from './components/panels/ReviewCycleCard.tsx';
import { TargetsMonthCard } from './components/panels/TargetsMonthCard.tsx';
import { UpNextCard } from './components/panels/UpNextCard.tsx';
import { SetupCard } from './components/cards/SetupCard.tsx';
import { TeamCard, TeamFacts } from './components/cards/TeamCard.tsx';
import { HOME_PAGE } from './copy.ts';
import { attentionRows, firstName, primaryOf } from './model.ts';
import styles from './components/panels/panels.module.css';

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
  const creating = primary.action !== 'updateProgress' && !viewOnly;
  const { period } = data;
  return (
    <Page
      title={H.title}
      meta={H.greeting[data.greeting](firstName(data.me.displayName))}
      actions={
        <>
          {viewOnly ? null : (
            <NavButton href="/one-on-ones?schedule=new">
              <Icon name="calendar" />
              {H.secondary}
            </NavButton>
          )}
          <NavButton variant="primary" data-tour="home.primary" href={viewOnly ? '/goals' : primary.href}>
            <Icon name={creating ? 'plus' : 'line-chart'} />
            {viewOnly ? H.primary.openGoals : H.primary[primary.action]}
          </NavButton>
        </>
      }
    >
      {home.outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Toolbar
          className={cx(styles.toolbar)}
          aria-label={H.period.label}
          start={
            <span className={styles.range}>
              {`${shortDay(period.from)} – ${shortDay(period.to)} ${period.to.slice(0, 4)}`}
            </span>
          }
          end={<PeriodControl period={search.period ?? data.periods.current} periods={data.periods.quarters} current={data.periods.current} />}
        />
        <HomeKpis data={data} />
        <DashRow height="chart" columns="2-1">
          <GoalProgressCard series={data.goals.series} />
          <AttentionCard rows={attentionRows(data.attention, tasks, data.today, search.period === undefined ? '' : `period=${search.period}`)} />
        </DashRow>
        <DashRow height="panel" columns="1-1-1">
          <ReviewCycleCard cycle={data.cycle} isAdmin={data.isAdmin} />
          <TargetsMonthCard months={data.targets.byMonth} />
          <UpNextCard data={data.oneOnOnes} today={data.today} viewOnly={viewOnly} />
        </DashRow>
        <GettingStartedSection checklists={data.checklists} viewOnly={viewOnly} />
        {data.team === null ? null : <TeamFacts data={data.team} />}
        {data.team === null || data.team.people.length === 0 ? null : (
          <DashRow height="panel" columns="1">
            <TeamCard data={data.team} />
          </DashRow>
        )}
        {data.setup === null ? null : <SetupCard data={data.setup} />}
      </Dash>
      <CheckinOverlays open="write" />
    </Page>
  );
}
