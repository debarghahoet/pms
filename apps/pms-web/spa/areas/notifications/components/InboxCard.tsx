// The items in one card of the chart row's height: a row for each, newest first, scrolling inside the card; or a short centred message in the same
// height when there are none (or the list could not be read). As the tasks card does, so the page lands in the boxes its skeleton stood in.
import type { PilotNotification } from '@pms/contracts/api';
import { Card, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import styles from '../notifications.module.css';
import { NotificationRow, NotificationRowSkeleton } from './NotificationRow.tsx';

export interface InboxCardProps {
  /** The items to show, or null while they load. */
  items: readonly PilotNotification[] | null;
  now: number;
  /** Shown instead of the rows when there are none, or when the list could not be read. */
  message?: string | undefined;
  onOpen?: ((id: string) => void) | undefined;
}

export function InboxCard({ items, now, message, onOpen }: InboxCardProps): ReactNode {
  if (message !== undefined) return <EmptyCard kind="rows" heading={COPY.card.heading} icon="bell" message={message} />;
  return (
    <Card as="section" fixed padding="sm" icon="bell" heading={COPY.card.heading}>
      {items === null ? (
        <ul className={styles.rows} role="list" aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <NotificationRowSkeleton key={index} />
          ))}
        </ul>
      ) : (
        <ul className={styles.rows} role="list" aria-label={COPY.card.caption}>
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} now={now} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </Card>
  );
}
