// The Targets section of a goal's drawer: the targets that count toward the goal, each as one bar (the achievement, with a tick where
// the pace says it should be) under its metric and who it is for. A target opens in the Targets area's own drawer. Only targets the
// caller may read are listed; the goal's progress counts every one, and a line says how many are not shown. Nothing is drawn for a
// goal no target counts toward.
import type { WsOkrGoalTarget, WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Link, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Figure, Muted, Words } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { Block } from './Block.tsx';
import styles from './detail.module.css';

/** The bar's colour: the family of the pace it is at (green for ahead and on pace, amber for behind), the accent before there is a pace. */
const TONE = { ahead: 'positive', on_pace: 'positive', behind: 'warning' } as const;

function TargetRow({ target }: { target: WsOkrGoalTarget }): ReactNode {
  const T = GOALS.drawer.targets;
  return (
    <li className={styles.kr}>
      <div className={styles.krHead}>
        <Words>
          <Link variant="standalone" href={`/targets?target=${target.id}`}>
            {target.metricName}
          </Link>
          <Muted>{T.line(target.subject.displayName, target.periodLabel)}</Muted>
        </Words>
        <Figure>{T.percent(target.achievementPercent)}</Figure>
      </div>
      <ProgressBar
        label={target.metricName}
        hideLabel
        hideValue
        value={target.achievementPercent}
        tick={target.elapsedPercent}
        valueText={T.valueText(target.achievementPercent, target.elapsedPercent)}
        tone={target.pace === null ? 'accent' : TONE[target.pace]}
      />
    </li>
  );
}

export function TargetsSection({ detail }: { detail: WsOkrObjectiveDetail }): ReactNode {
  const { targets, targetCount } = detail;
  if (targetCount === 0) return null;
  const hidden = targetCount - targets.length;
  return (
    <Block title={GOALS.drawer.targets.title}>
      <Muted as="p">{GOALS.drawer.targets.note}</Muted>
      {targets.length === 0 ? null : (
        <ul className={styles.krList} role="list">
          {targets.map((target) => (
            <TargetRow key={target.id} target={target} />
          ))}
        </ul>
      )}
      {hidden > 0 ? <Muted as="p">{GOALS.drawer.targets.hidden(hidden, targets.length > 0)}</Muted> : null}
    </Block>
  );
}
