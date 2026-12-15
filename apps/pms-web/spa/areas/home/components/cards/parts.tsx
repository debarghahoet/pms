// The small parts the cards are built from, so a row of a goal, a target, a meeting and a person look alike: the card's
// "see all" link, a short list, a row with a status chip, and a row for a person. Presentational.
import { Avatar, Link, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import text from '../text.module.css';
import styles from './cards.module.css';

/**
 * A card's link to everything behind it: at the heading's end. `label` is its full name when the words shown are short
 * (so a card that is narrow keeps the link on the heading's row), for assistive technology and for a tooltip-free page.
 */
export function SeeAll({ href, children, label }: { href: string; children: ReactNode; label?: string }): ReactNode {
  return (
    <Link variant="standalone" goTo href={href} {...(label === undefined ? {} : { 'aria-label': label })}>
      {children}
    </Link>
  );
}

/** A short list inside a card. */
export function MiniList({ children }: { children: ReactNode }): ReactNode {
  return (
    <ul className={styles.mini} role="list">
      {children}
    </ul>
  );
}

/** One row: a link that covers the row, a status chip beside it, and what goes under (a bar, a line of meta). */
export function MiniRow({ href, title, chip, children }: { href: string; title: string; chip?: ReactNode; children?: ReactNode }): ReactNode {
  return (
    <li className={styles.miniRow}>
      <div className={styles.miniHead}>
        <Link variant="standalone" href={href} className={cx(styles.miniLink)}>
          {title}
        </Link>
        {chip}
      </div>
      {children}
    </li>
  );
}

/** One row for a person: their avatar, a link that covers the row, an optional chip, and the line under their name. */
export function PersonRow({ name, href, linkText, chip, children }: { name: string; href: string; linkText: string; chip?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <li className={styles.miniRow}>
      <div className={styles.person}>
        <Avatar name={name} size="sm" />
        <div className={styles.personWords}>
          <div className={styles.miniHead}>
            <Link variant="standalone" href={href} className={cx(styles.miniLink)}>
              {linkText}
            </Link>
            {chip}
          </div>
          {children}
        </div>
      </div>
    </li>
  );
}

/** A line of muted meta text under a row's title. */
export function Meta({ children }: { children: ReactNode }): ReactNode {
  return <p className={text.meta}>{children}</p>;
}

/** A figure in a list of facts that opens the records behind it: named by what it counts, not by the figure alone. */
export function FactLink({ term, href, children }: { term: string; href: string; children: string }): ReactNode {
  return (
    <Link variant="standalone" href={href} className={cx(styles.factLink)} aria-label={HOME_PAGE.linkName(term, children)}>
      {children}
    </Link>
  );
}
