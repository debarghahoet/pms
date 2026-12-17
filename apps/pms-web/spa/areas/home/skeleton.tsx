// Home while API-330 loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for. It is the
// page's own header, toolbar, figures and rows of cards at the same row heights, with bars where the data's words will be, so
// the loaded page lands in the same boxes. What depends on who the person is (their getting-started list, a manager's or an
// admin's block) is not drawn: it arrives below what is always there.
import { Card, KpiStrip, Menu, SkeletonBar, Toolbar, cx } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { Page, SkeletonAction, SkeletonChartSwitch } from '../../shared/layout.tsx';
import { periodState, quarterKeyOf } from '../../shared/period.ts';
import { Kpi } from '../_kit/Kpi.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { AttentionItemSkeleton } from './components/attention/AttentionItem.tsx';
import attention from './components/attention/attention.module.css';
import header from './components/header.module.css';
import panels from './components/panels/panels.module.css';
import { PeriodControl } from './components/period/PeriodControl.tsx';
import { HOME_PAGE } from './copy.ts';

const homeApi = getRouteApi('/signed-in/home');
const H = HOME_PAGE;

function FigureSkeleton({ label, chart }: { label: string; chart: 'trend' | 'columns' }): ReactNode {
  return <Kpi loading label={label} value={0} helper="" {...(chart === 'trend' ? { trend: [] } : { columns: [] })} href="/home" />;
}

/** A card's frame while it loads: its icon and heading, and bars where the body's words will be. */
function CardSkeleton({ heading, icon, rows = 0, chart = false }: { heading: string; icon: 'line-chart' | 'tasks' | 'cycle' | 'target' | 'calendar'; rows?: number; chart?: boolean }): ReactNode {
  return (
    <Card as="section" fixed {...(chart ? { className: cx(panels.chartCard), view: <SkeletonChartSwitch /> } : {})} icon={icon} heading={heading} moreHeld>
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

export function HomePending(): ReactNode {
  const period = homeApi.useSearch().period ?? '';
  // the attention list and Up next are today's whatever quarter is chosen, and their titles say so: the skeleton prints the title the loaded card will (the address leaves the running quarter out)
  const running = period === '' || periodState(period, quarterKeyOf(istToday())) === 'current';
  const attentionTitle = running ? H.attention.title : H.attention.titleToday;
  const viewOnly = useViewOnly();
  return (
    // the header holds the loaded page's boxes: the greeting's line, the primary action (pending; its box is the same whichever words the data
    // gives it) and the overflow menu, which a person viewing as someone does not have (the hint says so)
    <Page
      title={H.title}
      purpose={H.purpose}
      meta={<SkeletonBar width="60%" />}
      busy
      actions={
        <>
          <SkeletonAction className={cx(header.primary)} icon="line-chart">
            {viewOnly ? H.primary.openGoals : H.primary.updateProgress}
          </SkeletonAction>
          {viewOnly ? null : <Menu kind="more" label={H.moreActions} items={[{ id: 'schedule', label: H.secondary, href: '/one-on-ones?schedule=new' }]} />}
        </>
      }
    >
      <Dash>
        <Toolbar aria-label={H.period.label} end={<PeriodControl period={period} periods={[]} />} />
        <DashRow height="chart" columns="2-1">
          <CardSkeleton heading={attentionTitle} icon="tasks" rows={3} />
          <CardSkeleton heading={running ? H.upNext.title : H.upNext.titleToday} icon="calendar" rows={2} />
        </DashRow>
        <KpiStrip>
          <FigureSkeleton label={H.kpis.progress} chart="trend" />
          <FigureSkeleton label={H.kpis.achievement} chart="trend" />
          <FigureSkeleton label={H.kpis.held} chart="columns" />
          <FigureSkeleton label={H.kpis.feedback} chart="columns" />
        </KpiStrip>
        <DashRow height="chart" columns="1">
          <CardSkeleton heading={H.progress.title} icon="line-chart" chart />
        </DashRow>
        <DashRow height="panel" columns="1-1">
          <CardSkeleton heading={H.cycle.title} icon="cycle" />
          <CardSkeleton heading={H.byMonth.title} icon="target" />
        </DashRow>
      </Dash>
    </Page>
  );
}
