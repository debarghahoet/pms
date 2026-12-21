// The ONE notifications list (P12; ui-standards 3.1a and 3.8a), used by the popover the bell opens and by the Notifications page: one row with the
// Unread/All switch at the start and "Mark all read" at its end (never stacked, at every width), then the list in a box of one size: five rows high in
// the popover (it scrolls inside), the page's chart-row card on the page. Loading, empty and failed are the same boxes. It is controlled: the page keeps
// `show` in its address, the popover in its own state. It knows nothing of where its data comes from, so the shell may import it (no workspace reads).
import type { PilotNotification } from '@pms/contracts/api';
import { Button, Card, EmptyState, ScrollArea, SegmentedControl, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { VIEW_ONLY_REASON_ID } from '../../../shared/viewAs/copy.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import { type NotificationsShow, viewOf } from '../model.ts';
import { NotificationRow, NotificationRowSkeleton } from './NotificationRow.tsx';
import styles from '../notifications.module.css';

const OPTIONS = [
  { id: 'unread', label: COPY.switch.unread },
  { id: 'all', label: COPY.switch.all },
] as const;

export interface NotificationsListProps {
  /** Where it sits: the bell's popover, or the Notifications page. */
  variant: 'popover' | 'page';
  show: NotificationsShow;
  onShowChange: (show: NotificationsShow) => void;
  /** Every item (the view filters them), or null while they load. */
  items: readonly PilotNotification[] | null;
  /** The list could not be read. */
  failed?: boolean;
  /** Epoch milliseconds the times are told from. */
  now: number;
  /** A row opened: mark it read; in the popover, close it. */
  onOpen?: ((item: PilotNotification) => void) | undefined;
  onMarkAll: () => void;
  marking?: boolean;
  /** An admin viewing as someone: "Mark all read" is off, with the banner's reason. */
  viewOnly?: boolean;
}

export function NotificationsList({ variant, show, onShowChange, items, failed = false, now, onOpen, onMarkAll, marking = false, viewOnly = false }: NotificationsListProps): ReactNode {
  const loading = items === null && !failed;
  const shown = items === null ? [] : viewOf(items, show);
  const message = failed ? COPY.failed : shown.length === 0 ? COPY.empty[show] : null;
  const page = variant === 'page';

  const markAll = loading ? (
    // the loaded button, inert, so its box is final from the first paint
    <div className={styles.inert} inert aria-hidden="true">
      <Button variant="quiet" className={cx(styles.markAll)}>
        {COPY.markAll}
      </Button>
    </div>
  ) : (
    <Button
      variant="quiet"
      className={cx(styles.markAll)}
      isPending={marking}
      pendingLabel={COPY.marking}
      {...(viewOnly ? { disabledReasonId: VIEW_ONLY_REASON_ID } : {})}
      onPress={onMarkAll}
    >
      {COPY.markAll}
    </Button>
  );
  const switchRow = (
    <div className={styles.switchRow} data-variant={variant}>
      <SegmentedControl aria-label={COPY.switch.label} options={OPTIONS} value={show} onChange={(id) => onShowChange(id === 'all' ? 'all' : 'unread')} />
      {markAll}
    </div>
  );

  const empty = message === null ? null : <EmptyState title={message} headingLevel={page ? 2 : 3} bordered={page} placeholder={{ kind: 'rows' }} className={cx(styles.fill)} />;
  const rows =
    items === null ? (
      <ul className={styles.rows} role="list" aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => (
          <NotificationRowSkeleton key={index} />
        ))}
      </ul>
    ) : (
      <ul className={styles.rows} role="list" aria-label={COPY.card.caption}>
        {shown.map((item) => (
          <NotificationRow key={item.id} item={item} now={now} onOpen={onOpen} />
        ))}
      </ul>
    );

  if (!page) {
    return (
      <div className={styles.popoverList}>
        {switchRow}
        <div className={styles.area}>
          <ScrollArea aria-label={COPY.card.caption}>{empty ?? rows}</ScrollArea>
        </div>
      </div>
    );
  }
  return (
    <>
      {switchRow}
      <DashRow height="chart" columns="1">
        {empty ?? (
          <Card as="section" fixed padding="sm" icon="bell" heading={COPY.card.heading}>
            {rows}
          </Card>
        )}
      </DashRow>
    </>
  );
}
