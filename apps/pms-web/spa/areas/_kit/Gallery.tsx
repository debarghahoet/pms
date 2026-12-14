// The kit's card anatomy in one page: every variant of the card skeleton, the KPI strip (plain, with deltas coloured by meaning, and
// scrolling), the empty card, the bar list and the summary row, with synthetic data. It is for the design review and for the SVG
// exporter to harvest every variant (`data-component` names each one); nothing links to it from the product.
// Wiring (the router is not this lane's file): in `spa/router.tsx`, under `signedInLayout.addChildren`, add the route
// `createRoute({ getParentRoute: () => signedInLayout, path: '/_kit', component: KitGallery })` only when `import.meta.env.MODE === 'staging'`.
import { AreaChart, BarList, Card, ChartLegend, DataTable, type DataTableColumn, EmptyCard, InlineMessage, KpiStrip, KpiStripItem, SegmentedControl, SummaryRow } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { Dash, DashRow } from './dash.tsx';

const WEEKS = ['1 Oct', '8 Oct', '15 Oct', '22 Oct', '29 Oct', '5 Nov', '12 Nov', '19 Nov'];
const MINE = [4, 11, 18, 22, 31, 38, 47, 57];
const COMPANY = [6, 14, 20, 27, 36, 44, 55, 66];

const DEPARTMENTS = [
  { id: 'eng', label: 'Engineering', value: 128 },
  { id: 'pro', label: 'Product', value: 96 },
  { id: 'mkt', label: 'Marketing', value: 71 },
  { id: 'ops', label: 'Operations', value: 44 },
  { id: 'peo', label: 'People', value: 21 },
  { id: 'fin', label: 'Finance', value: 9 },
];
const LONG = 'Customer success, partnerships and field operations for the western region';

interface Row {
  id: string;
  name: string;
  owner: string;
  progress: string;
}
const ROWS: readonly Row[] = DEPARTMENTS.map((d, i) => ({ id: d.id, name: `${d.label} goals`, owner: `Team lead ${i + 1}`, progress: `${(i + 3) * 9}%` }));
const COLUMNS: readonly DataTableColumn<Row>[] = [
  { id: 'name', header: 'Goal', cell: (r) => r.name },
  { id: 'owner', header: 'Owner', cell: (r) => r.owner },
  { id: 'progress', header: 'Progress', cell: (r) => r.progress, align: 'end', width: '20%' },
];

/** The legend, with each series' total, over the chart: at the card's height, and larger in its drawer. */
function chart(kind: 'area' | 'columns', height: number): ReactNode {
  return (
    <>
      <ChartLegend
        items={[
          { label: 'Mine', tone: 'primary', shape: 'line', total: '57%' },
          { label: 'Team', tone: 'secondary', shape: 'line', total: '66%' },
        ]}
      />
      <AreaChart
        label="Goal progress over time"
        kind={kind}
        height={height}
        categories={WEEKS}
        max={100}
        format={(v) => `${Math.round(v)}%`}
        series={[
          { id: 'mine', label: 'Mine', tone: 'primary', values: MINE },
          { id: 'team', label: 'Team', tone: 'secondary', values: COMPANY },
        ]}
      />
    </>
  );
}

function ProgressCard(): ReactNode {
  const [kind, setKind] = useState<'area' | 'columns'>('area');
  return (
    <Card
      as="section"
      fixed
      icon="line-chart"
      heading="Goal progress over time"
      info="The average progress of the goals you own, week by week, against your team's."
      view={
        <SegmentedControl
          size="sm"
          aria-label="Chart type"
          value={kind}
          onChange={(id) => setKind(id === 'columns' ? 'columns' : 'area')}
          options={[
            { id: 'area', label: 'Line', icon: 'line-chart', iconOnly: true },
            { id: 'columns', label: 'Columns', icon: 'chart', iconOnly: true },
          ]}
        />
      }
      expand={{
        label: 'Expand Goal progress over time',
        content: chart(kind, 380),
        table: <DataTable caption="Goal progress by week" columns={[{ id: 'week', header: 'Week of', cell: (w: string) => w }, { id: 'mine', header: 'Mine', align: 'end', cell: (w: string) => `${MINE[WEEKS.indexOf(w)]}%` }, { id: 'team', header: 'Team', align: 'end', cell: (w: string) => `${COMPANY[WEEKS.indexOf(w)]}%` }]} rows={WEEKS} rowKey={(w) => w} />,
      }}
      more={{ label: 'More for Goal progress over time', items: [{ id: 'open', label: 'Open goals' }, { id: 'csv', label: 'Download CSV' }] }}
    >
      {chart(kind, 260)}
    </Card>
  );
}

const TILES = [
  { label: 'Goals on track', value: 38, unit: 'of 64', delta: { value: 6, unit: 'pts', period: 'vs last quarter' }, tone: 'positive' as const, info: 'Goals whose progress is at or ahead of the share of the quarter gone.' },
  { label: 'Overdue items', value: 7, delta: { value: 3, period: 'vs last quarter' }, down: true, tone: 'danger' as const },
  { label: 'Feedback received', value: 24, delta: { value: -2, period: 'vs last quarter' } },
  { label: '1:1s held', value: 9, delta: { value: 0, period: 'vs last quarter' } },
];

/** The kit's anatomy gallery. */
export function KitGallery(): ReactNode {
  return (
    <Dash>
      <KpiStrip aria-label="Four figures">
        {TILES.map((t) => (
          <KpiStripItem key={t.label} label={t.label} value={t.value} {...(t.unit ? { unit: t.unit } : {})} delta={t.delta} goodDirection={t.down ? 'down' : 'up'} tone={t.tone ?? 'neutral'} {...(t.info ? { info: t.info } : {})} trend={[2, 4, 3, 6, 5, 8]} trendLabel={`${t.label}, last 6 weeks`} />
        ))}
      </KpiStrip>
      <KpiStrip aria-label="Seven figures with seven-digit values">
        {Array.from({ length: 7 }, (_, i) => (
          <KpiStripItem key={i} label={`Revenue line ${i + 1}`} value="12,34,567" {...(i % 2 === 0 ? { unit: '%' } : {})} delta={{ value: i % 2 === 0 ? 4.2 : -1.8, unit: '%', period: 'vs last month' }} goodDirection={i === 3 ? 'down' : 'up'} />
        ))}
      </KpiStrip>
      <DashRow height="chart" columns="2-1">
        <ProgressCard />
        <Card as="section" fixed icon="chart" heading="Goals by department" info="How many open goals each department owns, largest first.">
          <BarList aria-label="Goals by department" rows={[DEPARTMENTS[0]!, DEPARTMENTS[1]!, { id: 'long', label: LONG, value: 80 }, ...DEPARTMENTS.slice(2), ]} viewAll={{ label: 'View all', onPress: () => undefined }} />
        </Card>
      </DashRow>
      <DashRow height="panel" columns="1-1-1">
        <EmptyCard kind="rows" heading="Needs your attention" info="What is waiting for you, most urgent first." message="Nothing is waiting for you." />
        <EmptyCard kind="rows" heading="Goals this quarter" message="No goals this quarter yet." action={{ label: 'Add goal', onPress: () => undefined }} />
        <Card as="section" fixed heading="Goals" filter={<SegmentedControl size="sm" aria-label="Show" value="all" onChange={() => undefined} options={[{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }]} />}>
          <DataTable caption="Goals" flush truncate columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />
        </Card>
      </DashRow>
      <SummaryRow
        aria-label="Goal summary"
        columns={[
          { id: 'owner', label: 'Owner', value: 'Tech Manager A' },
          { id: 'period', label: 'Period', value: 'Q4 2026' },
          { id: 'progress', label: 'Progress', value: '64%', bar: { value: 64, label: 'Progress' } },
          { id: 'status', label: 'Status', value: 'On track' },
          { id: 'trend', label: 'Last 8 weeks', value: '+11 pts', trend: { values: MINE, label: 'Progress, last 8 weeks' } },
          { id: 'update', label: 'Last update', value: '9 Dec' },
        ]}
      />
      <SummaryRow aria-label="Long values" columns={Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, label: LONG, value: LONG }))} />
      {/* the error message shows only when a send fails, so no screen capture meets it: it is drawn here for the component export */}
      <InlineMessage variant="error">That couldn't be sent. Check your connection and try again.</InlineMessage>
    </Dash>
  );
}
