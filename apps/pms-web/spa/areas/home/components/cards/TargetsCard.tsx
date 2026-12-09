// "Your targets": the average achievement, and the targets to look at first with their pace. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, Delta, EmptyState, ProgressBar, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { NavButton } from '../NavButton.tsx';
import styles from './cards.module.css';
import text from '../text.module.css';
import { Meta, MiniList, MiniRow, SeeAll } from './parts.tsx';

const H = HOME_PAGE;

const PACE_TONE = { ahead: 'positive', on_pace: 'info', behind: 'warning' } as const satisfies Record<string, StatusTone>;

export interface TargetsCardProps {
  data: WsHome['targets'];
  period: WsHome['period']['key'];
}

export function TargetsCard({ data: targets, period }: TargetsCardProps): ReactNode {
  return (
    <Card as="section" className="motion-rise" heading={H.targets.title} actions={<SeeAll href="/targets">{H.targets.all}</SeeAll>}>
      {targets.total === 0 ? (
        <EmptyState size="compact" title={H.targets.empty.title} action={<NavButton href="/targets">{H.targets.empty.action}</NavButton>}>
          {H.targets.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <ProgressBar label={H.tiles.achievement} value={targets.averageAchievement ?? 0} tone={targets.behind > 0 ? 'warning' : 'accent'} />
          <p className={styles.summary}>
            <span>{H.targets.count(targets.total)}</span>
            {targets.achievementChange === null ? (
              <span className={text.meta}>{H.period.noEarlier}</span>
            ) : (
              <Delta value={targets.achievementChange} unit={H.period.points} period={H.period.vs[period]} />
            )}
          </p>
          <MiniList>
            {targets.top.map((target) => (
              <MiniRow
                key={target.id}
                href={`/targets?target=${target.id}`}
                title={target.metricName}
                chip={
                  <StatusChip tone={target.pace === null ? 'neutral' : PACE_TONE[target.pace]} icon={target.pace === 'behind' ? 'triangle' : target.pace === null ? 'dash' : 'check'}>
                    {target.pace === null ? H.targets.pace.notStarted : H.targets.pace[target.pace]}
                  </StatusChip>
                }
              >
                <ProgressBar
                  label={target.metricName}
                  hideLabel
                  size="sm"
                  value={Math.min(100, target.achievement)}
                  valueText={H.targets.achieved(target.achievement)}
                  tone={target.pace === 'behind' ? 'warning' : 'accent'}
                />
                <Meta>{target.periodLabel}</Meta>
              </MiniRow>
            ))}
          </MiniList>
        </div>
      )}
    </Card>
  );
}
