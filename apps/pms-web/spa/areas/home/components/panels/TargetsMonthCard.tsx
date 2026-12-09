// "Target achievement by month": the mean achievement of the person's targets at the end of each of the last six months, as
// columns, the current month solid, a dashed line at the target. With no target it says so, centred, in the same card.
import type { WsHome } from '@pms/contracts/api';
import { Card, ColumnChart, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { longMonth, shortMonth } from '../../../_kit/dates.ts';
import { HOME_PAGE } from '../../copy.ts';
import { NavButton } from '../NavButton.tsx';
import styles from './panels.module.css';

const T = HOME_PAGE.byMonth;

/** The chart's height in px: the panel row (312) less the card's padding (16 a side on a list or panel card), header and gaps. */
export const PANEL_CHART_HEIGHT = 214;

export function TargetsMonthCard({ months }: { months: WsHome['targets']['byMonth'] }): ReactNode {
  const has = months.some((m) => m.achievement !== null);
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="target" heading={T.title} more={{ label: T.more, items: [{ id: 'open', label: T.open, href: '/targets' }] }}>
      {has ? (
        <div className={styles.columnsBody}>
          <ColumnChart
            label={T.title}
            height={PANEL_CHART_HEIGHT}
            categories={months.map((m) => shortMonth(m.month))}
            values={months.map((m) => m.achievement)}
            reference={{ value: 100, label: T.reference }}
            max={120}
            format={(v) => `${Math.round(v)}%`}
            summary={T.summary(months.map((m) => ({ month: longMonth(m.month), achievement: m.achievement })))}
          />
        </div>
      ) : (
        <EmptyState size="compact" title={T.empty.title} action={<NavButton href="/targets">{T.empty.action}</NavButton>}>
          {T.empty.body}
        </EmptyState>
      )}
    </Card>
  );
}
