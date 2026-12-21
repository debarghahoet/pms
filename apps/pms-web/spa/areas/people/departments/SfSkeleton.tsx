// The self feedback questions drawer while its sets are read: the content's own boxes (a department's choice or the company's note, three questions,
// the add field), so the content only fades in and nothing moves.
import { SkeletonBar, useSkeleton } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './sfQuestions.module.css';

const W = PEOPLE.departments.sfq;

export function SfSkeleton({ department }: { department: boolean }): ReactNode {
  const region = useSkeleton(true);
  return (
    <div className={styles.body} aria-label={W.loading} {...region}>
      {department ? (
        <div className={styles.choiceSkeleton}>
          <span className={styles.line}>
            <SkeletonBar width="50%" />
          </span>
          <span className={styles.helpLine}>
            <SkeletonBar width="70%" />
          </span>
          <span className={styles.optionsLine}>
            <SkeletonBar width="80%" />
          </span>
        </div>
      ) : (
        <p className={styles.note}>
          <SkeletonBar width="70%" />
        </p>
      )}
      <ol className={styles.list} aria-hidden="true">
        {['90%', '70%', '80%'].map((width) => (
          <li key={width} className={styles.row}>
            <span className={styles.number}>
              <SkeletonBar width="60%" />
            </span>
            <span className={styles.text}>
              <SkeletonBar width={width as `${number}%`} />
            </span>
            <span className={styles.menuBox} />
          </li>
        ))}
      </ol>
      <div className={styles.add}>
        <span className={styles.line}>
          <SkeletonBar width="30%" />
        </span>
        <span className={styles.fieldBox} />
        <span className={styles.buttons}>
          <span className={styles.buttonBox} />
        </span>
      </div>
    </div>
  );
}
