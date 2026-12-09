// The steps of one getting-started list, with how far along the person is. Presentational: given a list, it draws it.
import type { WsHomeChecklist } from '@pms/contracts/api';
import { Icon, Link, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { STEP_HREF } from '../../model.ts';
import text from '../text.module.css';
import styles from './checklist.module.css';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const G = HOME_PAGE.gettingStarted;

export function ChecklistSteps({ list }: { list: WsHomeChecklist }): ReactNode {
  const done = list.steps.filter((step) => step.done).length;
  return (
    <div className={styles.body}>
      <ProgressBar label={G.progressLabel} value={(done * 100) / list.steps.length} valueText={G.progress(done, list.steps.length)} hideLabel hideValue size="sm" />
      <ul className={styles.steps} role="list">
        {list.steps.map((step) => (
          <li key={step.id} className={styles.step}>
            <span className={styles.tick} data-done={step.done} aria-hidden="true">
              {step.done ? <Icon name="check" size="sm" /> : null}
            </span>
            <span className={styles.words}>
              <span className={text.title}>{G.step[step.id].title}</span>
              <span className={text.detail}>{G.stepHint(G.step[step.id].hint, step.progress)}</span>
            </span>
            <span className={styles.action}>
              {step.done ? (
                <StateChip kind="checklist" state="done">
                  {G.done}
                </StateChip>
              ) : (
                <Link variant="standalone" goTo href={STEP_HREF[step.id]}>
                  {G.step[step.id].action}
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
