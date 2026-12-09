// A titled group inside a drawer: a region named by its own h3, so the name a screen reader gives the region is the
// heading it reads. The drawer's title is the h2 above it. Used for the request drawer's blocks and the forms' groups.
// A group's problem is tied to it with `describedBy`, the id of the element that says it.
import { type ReactNode, useId } from 'react';
import styles from './Block.module.css';
import text from './text.module.css';

export function Block({ title, describedBy, children }: { title: string; describedBy?: string | undefined; children: ReactNode }): ReactNode {
  const headingId = useId();
  return (
    <section className={styles.block} aria-labelledby={headingId} aria-describedby={describedBy}>
      <h3 id={headingId} className={text.groupTitle}>
        {title}
      </h3>
      {children}
    </section>
  );
}
