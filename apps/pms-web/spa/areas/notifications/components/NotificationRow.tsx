// One inbox item as a list row: a bare glyph for what it is about, the sentence, then when it came (and its deadline, or "Done"), an unread dot and a
// chevron. The whole row is the one link; opening it marks the item read (the owner's `onOpen`, which also closes the popover). Its skeleton has the
// same boxes (the loading state).
import { Icon, Link, SkeletonBar, cx } from '@pms/ui';
import type { PilotNotification } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import { glyphOf, isUnread, metaOf, urgencyOf } from '../model.ts';
import styles from '../notifications.module.css';

export interface NotificationRowProps {
  item: PilotNotification;
  /** Epoch milliseconds the times are told from. */
  now: number;
  /** Called as the row opens its link, whether or not the item is unread: the owner marks it read and, in the popover, closes it. */
  onOpen?: ((item: PilotNotification) => void) | undefined;
}

export function NotificationRow({ item, now, onOpen }: NotificationRowProps): ReactNode {
  const unread = isUnread(item);
  const urgency = urgencyOf(item);
  return (
    <li className={styles.row}>
      <Link variant="standalone" href={item.href} className={cx(styles.rowLink)} onPress={() => onOpen?.(item)}>
        <span className={styles.glyph} data-urgency={urgency ?? undefined} aria-hidden="true">
          <Icon name={glyphOf(item)} size="sm" />
        </span>
        {/* the space between the lines is how axe's label-content-name-mismatch reads the visible words as two */}
        <span className={styles.words}>
          <span className={styles.title}>
            {unread ? <VisuallyHidden elementType="span">{`${COPY.unread}. `}</VisuallyHidden> : null}
            {COPY.sentence[item.kind](item)}
          </span>{' '}
          <span className={styles.meta}>{metaOf(item, now)}</span>
        </span>
        <span className={styles.dot} data-unread={unread ? 'true' : 'false'} aria-hidden="true" />
        <Icon name="chevron" direction="right" className={cx(styles.go)} />
      </Link>
    </li>
  );
}

/** A row while the list loads: the same boxes, with bars where the words will be. Hidden from screen readers. */
export function NotificationRowSkeleton(): ReactNode {
  return (
    <li className={styles.row} aria-hidden="true">
      <div className={styles.rowLink}>
        <span className={styles.glyph} />
        <span className={styles.words}>
          <span className={styles.title}>
            <SkeletonBar width="60%" />
          </span>
          <span className={styles.meta}>
            <SkeletonBar width="40%" />
          </span>
        </span>
        <span className={styles.dot} />
        <span />
      </div>
    </li>
  );
}
