// My team while it loads: the routes' `pendingComponent`s, which the router shows once a load has taken 300 ms (11 §11.4 rule 4). They are
// imported by ./area.ts, so they are in the eager bundle, not the chunk they stand in for. Each is the page's own header, toolbar, figures and
// rows of cards at the same row heights, with bars where the data's words will be, so the loaded page lands in the same boxes. What depends on
// the data's length (how many people, whether anyone needs a look) is not drawn: the people table is its five skeleton rows.
import { Card, DataTable, KpiStrip, SkeletonBar, Toolbar, cx } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { Page, SkeletonAction, SkeletonChartSwitch } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { periodState, quarterKeyOf } from '../../shared/period.ts';
import { Kpi } from '../_kit/Kpi.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { AttentionItemSkeleton } from './components/AttentionItem.tsx';
import attention from './components/attention.module.css';
import { PeriodControl } from './components/PeriodControl.tsx';
import { ShowFilter } from './components/ShowFilter.tsx';
import styles from './components/team.module.css';
import { GOAL_COLUMNS, PEOPLE_COLUMNS, TARGET_COLUMNS } from './columns.ts';
import { PERSON, TEAM } from './copy.ts';

const teamApi = getRouteApi('/signed-in/team');
const personApi = getRouteApi('/signed-in/team/$personId');

function FigureSkeleton({ label }: { label: string }): ReactNode {
  return <Kpi loading label={label} value={0} helper="" />;
}

/** A card's frame while it loads: its icon and heading, and bars where the body's words will be. */
function CardSkeleton({ heading, icon, rows = 0, more = false, chart = false }: { more?: boolean; chart?: boolean; heading: string; icon: 'users' | 'tasks' | 'line-chart' | 'goal' | 'target' | 'calendar' | 'clipboard' | 'message'; rows?: number }): ReactNode {
  return (
    <Card as="section" fixed padding="sm" icon={icon} heading={heading} {...(more ? { moreHeld: true } : {})} {...(chart ? { view: <SkeletonChartSwitch /> } : {})}>
      {rows === 0 ? (
        <SkeletonBar width="100%" />
      ) : (
        <ul className={attention.rows} role="list">
          {Array.from({ length: rows }, (_, index) => (
            <AttentionItemSkeleton key={index} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A table card while it loads: the table's own skeleton rows, in the columns the loaded table has. */
function TableSkeleton<T>({ heading, icon, caption, columns }: { heading: string; icon: 'users' | 'goal' | 'target'; caption: string; columns: readonly { id: string; header: string; width?: string; align?: 'start' | 'end' }[] }): ReactNode {
  return (
    <Card as="section" fixed padding="sm" icon={icon} heading={heading} moreHeld>
      <DataTable<T> loading flush truncate caption={caption} columns={columns.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} />
    </Card>
  );
}

export function TeamPending(): ReactNode {
  const period = teamApi.useSearch().period ?? '';
  // the attention list is today's whatever quarter is chosen, and its title says so: the skeleton prints the title the loaded card will
  const attentionTitle = period === '' || periodState(period, quarterKeyOf(istToday())) === 'current' ? TEAM.attention.title : TEAM.attention.titleToday;
  return (
    <Page title={TEAM.title} purpose={TEAM.purpose} meta={<SkeletonBar width="20%" />} busy>
      <Dash>
        <Toolbar aria-label={TEAM.toolbar} className={cx(styles.toolbar)} end={<><ShowFilter value={undefined} /><PeriodControl period={period} periods={[]} /></>} />
        <DashRow height="chart" columns="1-2">
          <CardSkeleton heading={attentionTitle} icon="tasks" rows={3} />
          <TableSkeleton<never> heading={TEAM.people.title} icon="users" caption={TEAM.people.caption} columns={PEOPLE_COLUMNS} />
        </DashRow>
        <KpiStrip>
          <FigureSkeleton label={TEAM.kpi.progress} />
          <FigureSkeleton label={TEAM.kpi.achievement} />
          <FigureSkeleton label={TEAM.kpi.held} />
          <FigureSkeleton label={TEAM.kpi.reviews} />
        </KpiStrip>
        <DashRow height="panel" columns="2-1">
          <CardSkeleton heading={TEAM.progress.title} icon="line-chart" more chart />
          <CardSkeleton heading={TEAM.standing.title} icon="goal" more />
        </DashRow>
      </Dash>
    </Page>
  );
}

export function PersonPending(): ReactNode {
  const period = personApi.useSearch().period ?? '';
  const viewOnly = useViewOnly();
  return (
    <Page title={PERSON.title} purpose={PERSON.purpose} back={PERSON.back} meta={<SkeletonBar width="30%" />} busy actions={viewOnly ? null : <SkeletonAction icon="calendar">{PERSON.schedule}</SkeletonAction>}>
      <Dash>
        <Toolbar aria-label={PERSON.toolbar} className={cx(styles.toolbar)} end={<PeriodControl period={period} periods={[]} />} />
        <DashRow height="panel" columns="1-1">
          <TableSkeleton<never> heading={PERSON.cards.goals.title} icon="goal" caption={PERSON.cards.goals.caption('current', '')} columns={GOAL_COLUMNS} />
          <TableSkeleton<never> heading={PERSON.cards.targets.title} icon="target" caption={PERSON.cards.targets.caption('current', '')} columns={TARGET_COLUMNS} />
        </DashRow>
        <KpiStrip>
          <FigureSkeleton label={PERSON.kpi.progress} />
          <FigureSkeleton label={PERSON.kpi.achievement} />
          <FigureSkeleton label={PERSON.kpi.held} />
          <FigureSkeleton label={PERSON.kpi.feedback} />
        </KpiStrip>
        <DashRow height="chart" columns="1-1">
          <CardSkeleton heading={PERSON.cards.oneOnOnes.title} icon="calendar" />
          <CardSkeleton heading={PERSON.cards.checkins.title} icon="tasks" />
        </DashRow>
        <DashRow height="panel" columns="1-1">
          <CardSkeleton heading={PERSON.cards.reviews.title} icon="clipboard" />
          <CardSkeleton heading={PERSON.cards.feedback.title} icon="message" />
        </DashRow>
      </Dash>
    </Page>
  );
}
