import type { PilotKekaEventStatus } from '@pms/contracts/api';
import { Card, type StateFamily, StatusChip } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { pilotKekaEventsQuery } from '../queries.ts';
import styles from './orgTree.module.css';

const FAMILY: Readonly<Record<PilotKekaEventStatus, StateFamily>> = {
  applied: 'good',
  skipped_override: 'attention',
  needs_review: 'waiting',
  failed: 'problem',
};

export function KekaEventsCard(): ReactNode {
  const { api } = useWorkspace();
  const words = PEOPLE.tree;
  const query = useQuery(pilotKekaEventsQuery(api));
  const items = query.data?.items ?? [];

  return (
    <Card heading={words.kekaHeading}>
      {items.length === 0 ? (
        <p className={styles.nodeSub}>{words.kekaEmpty}</p>
      ) : (
        <div className={styles.itemList}>
          {items.map((ev) => (
            <div key={ev.id} className={styles.itemRow}>
              <div className={styles.nodeInfo}>
                <span className={styles.nodeName}>{ev.eventType}</span>
                <span className={styles.nodeSub}>{ev.summary}</span>
              </div>
              <StatusChip family={FAMILY[ev.status]}>{words.kekaStatuses[ev.status]}</StatusChip>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
