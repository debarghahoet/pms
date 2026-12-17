// Home's chunk: the dashboard. It reads API-330 (and, beside it, the check-in tasks of API-007) in its route's loader, so
// the page renders once, with its data, in rows of equal cards (the dashboard grid): the figures, then the progress chart beside
// what needs the person, then the cycle, the months and what is next. The getting-started card (folded once anything is
// ticked) and a manager's and an admin's blocks follow. The period is in the address (rule 12). Every figure is a link to the
// records behind it (rule 11).
import { getRouteApi } from '@tanstack/react-router';
import { Icon, Menu, Toolbar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { CheckinOverlays } from '../../shared/CheckinOverlays.tsx';
import { Page, PageError } from '../../shared/layout.tsx';
import { periodState } from '../../shared/period.ts';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { GettingStartedSection } from './components/checklist/GettingStartedSection.tsx';
import header from './components/header.module.css';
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
import { attentionRows, primaryOf, upNextMeetings } from './model.ts';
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
      <Page title={H.title} purpose={H.purpose}>
        <PageError>{H.failed}</PageError>
      </Page>
    );
  }

  const rows = attentionRows(data.attention, tasks, data.today, search.period === undefined ? '' : `period=${search.period}`);
  const primary = primaryOf(data);
  const state = periodState(data.period.key, data.periods.current);
  const quarter = H.period.name(data.period.key);
  const creating = primary.action !== 'updateProgress' && !viewOnly;
  return (
    <Page
      title={H.title}
      purpose={H.purpose}
      meta={H.greeting[data.greeting]}
      actions={
        <>
          <NavButton variant="primary" className={cx(header.primary)} data-tour="home.primary" href={viewOnly ? '/goals' : primary.href}>
            <Icon name={creating ? 'plus' : 'line-chart'} />
            {viewOnly ? H.primary.openGoals : H.primary[primary.action]}
          </NavButton>
          {viewOnly ? null : <Menu kind="more" label={H.moreActions} items={[{ id: 'schedule', label: H.secondary, href: '/one-on-ones?schedule=new' }]} />}
        </>
      }
    >
      {home.outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        <Toolbar
          className={cx(styles.toolbar)}
          aria-label={H.period.label}
          end={<PeriodControl period={search.period ?? data.periods.current} periods={data.periods.quarters} current={data.periods.current} />}
        />
        {/* what needs the person today comes first, with what is coming up beside it; the figures and charts follow (ui-standards 5.8) */}
        <DashRow height="chart" columns="2-1">
          <AttentionCard rows={rows} current={state === 'current'} viewing={viewOnly} />
          <UpNextCard meetings={upNextMeetings(data.oneOnOnes.upcoming, rows)} today={data.today} current={state === 'current'} />
        </DashRow>
        <HomeKpis data={data} />
        <DashRow height="chart" columns="1">
          <GoalProgressCard series={data.goals.series} empty={H.progress.empty(state, quarter)} />
        </DashRow>
        <DashRow height="panel" columns="1-1">
          <ReviewCycleCard cycle={data.cycle} isAdmin={data.isAdmin} empty={H.cycle.empty(state, quarter)} canStart={state === 'current'} />
          <TargetsMonthCard months={data.targets.byMonth} empty={H.byMonth.empty(state, quarter)} />
        </DashRow>
        <GettingStartedSection checklists={data.checklists} viewOnly={viewOnly} />
        {data.team === null ? null : (
          <DashRow height="kpi" columns="1">
            <TeamFacts data={data.team} state={state} quarter={quarter} />
          </DashRow>
        )}
        {data.team === null ? null : (
          <DashRow height="panel" columns="1">
            <TeamCard data={data.team} state={state} quarter={quarter} />
          </DashRow>
        )}
        {data.setup === null ? null : (
          <DashRow height="kpi" columns="1">
            <SetupCard data={data.setup} period={search.period} />
          </DashRow>
        )}
      </Dash>
      <CheckinOverlays open="write" />
    </Page>
  );
}
