// "Review cycle": how far the latest cycle has got, as a gauge, over the reviews the person may see (an admin's: everyone's).
// Counts only. A person with no cycle yet sees a short, centred empty state in the same card.
import type { WsHome } from '@pms/contracts/api';
import { Card, EmptyState, Gauge } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { NavButton } from '../NavButton.tsx';
import styles from './panels.module.css';

const R = HOME_PAGE.cycle;

/** Half the steps are the self reviews and half the managers' assessments: the share of both done. */
export function cycleCompletion(cycle: NonNullable<WsHome['cycle']>): number {
  return cycle.total === 0 ? 0 : Math.round(((cycle.selfDone + cycle.managerDone) / (2 * cycle.total)) * 100);
}

export function ReviewCycleCard({ cycle, isAdmin }: { cycle: WsHome['cycle']; isAdmin: boolean }): ReactNode {
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      padding="sm"
      icon="cycle"
      heading={R.title}
      more={{ label: R.more, items: [{ id: 'open', label: R.open, href: '/reviews' }] }}
    >
      {cycle === null ? (
        <EmptyState size="compact" title={R.empty.title} action={<NavButton href="/reviews">{isAdmin ? R.empty.adminAction : R.empty.action}</NavButton>}>
          {isAdmin ? R.empty.adminBody : R.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.gaugeBody}>
          <Gauge
            label={R.gauge}
            value={cycleCompletion(cycle)}
            caption={R.caption}
            summary={R.summary(cycle.name, cycleCompletion(cycle), cycle.selfDone, cycle.managerDone, cycle.total)}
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
      )}
    </Card>
  );
}
