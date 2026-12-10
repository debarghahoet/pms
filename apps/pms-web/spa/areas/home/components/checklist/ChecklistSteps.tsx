// The steps of one getting-started list, with how far along the person is. Presentational: given a list, it draws it.
// A step that is still to do is a link the width of its row (its title, in the row's ink, with the go-to chevron); a done step
// is its tick, named "Done", and plain words. So a row is two sizes and two inks: title and the muted line under it (rule 1.5).
import type { WsHomeChecklist } from '@pms/contracts/api';
import { Icon, Link, ProgressBar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { STEP_HREF } from '../../model.ts';
import text from '../text.module.css';
import styles from './checklist.module.css';

const G = HOME_PAGE.gettingStarted;

export function ChecklistSteps({ list }: { list: WsHomeChecklist }): ReactNode {
  const done = list.steps.filter((step) => step.done).length;
  return (
    <div className={styles.body}>
      <ProgressBar label={G.progressLabel} value={(done * 100) / list.steps.length} valueText={G.progress(done, list.steps.length)} hideLabel hideValue size="sm" />
      <ul className={styles.steps} role="list">
        {list.steps.map((step) => (
          <li key={step.id} className={styles.step}>
            {step.done ? (
              <span className={styles.tick} data-done="true" role="img" aria-label={G.done}>
                <Icon name="check" size="sm" />
              </span>
            ) : (
              <span className={styles.tick} data-done="false" aria-hidden="true" />
            )}
            <span className={styles.words}>
              {step.done ? (
                <span className={text.title}>{G.step[step.id].title}</span>
              ) : (
                <Link variant="standalone" goTo href={STEP_HREF[step.id]} className={cx(text.title, styles.stepLink)}>
                  {G.step[step.id].title}
                </Link>
              )}
              <span className={text.detail}>{G.stepHint(G.step[step.id].hint, step.progress)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
