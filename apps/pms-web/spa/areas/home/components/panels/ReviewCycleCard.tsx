// "Review cycle": how far the latest cycle has got, as a gauge, over the reviews the person may see (an admin's: everyone's).
// Counts only. A person with no cycle yet sees a short, centred empty state in the same card.
import type { WsHome } from '@pms/contracts/api';
import { Card, Gauge } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import styles from './panels.module.css';

const R = HOME_PAGE.cycle;

/** Half the steps are the self reviews and half the managers' assessments: the share of both done. */
export function cycleCompletion(cycle: NonNullable<WsHome['cycle']>): number {
  return cycle.total === 0 ? 0 : Math.round(((cycle.selfDone + cycle.managerDone) / (2 * cycle.total)) * 100);
}

/** `empty` is the card's line with no cycle in the quarter; only the running quarter offers to start one. */
export function ReviewCycleCard({ cycle, isAdmin, empty, canStart }: { cycle: WsHome['cycle']; isAdmin: boolean; empty: string; canStart: boolean }): ReactNode {
  if (cycle === null) {
    return <HomeEmptyCard icon="cycle" kind="gauge" heading={R.title} message={empty} {...(isAdmin && canStart ? { action: { href: '/reviews', label: R.startCycle } } : {})} />;
  }
  return (
    <Card
      as="section"
      fixed
      padding="sm"
      icon="cycle"
      heading={R.title}
      more={{ label: R.more, items: [{ id: 'open', label: R.open, href: '/reviews' }] }}
    >

        <div className={styles.gaugeBody}>
          <Gauge
            label={R.gauge}
            value={cycleCompletion(cycle)}
            caption={cycle.total === 0 ? R.nobody : R.caption}
            {...(cycle.total === 0 ? { valueText: HOME_PAGE.noFigure } : {})}
            summary={cycle.total === 0 ? R.nobodySummary(cycle.name) : R.summary(cycle.name, cycleCompletion(cycle), cycle.selfDone, cycle.managerDone, cycle.total)}
          />
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>{R.self}</dt>
              <dd>{R.of(cycle.selfDone, cycle.total)}</dd>
            </div>
            <div className={styles.fact}>
              <dt>{R.manager}</dt>
              <dd>{R.of(cycle.managerDone, cycle.total)}</dd>
            </div>
          </dl>
        </div>
    </Card>
  );
}
