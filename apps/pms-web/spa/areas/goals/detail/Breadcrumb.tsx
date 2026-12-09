// The goals this one is aligned to, from the top, above its details: each opens in place of this one. Nothing shows for a
// goal that is not aligned to another.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Icon } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';
import { HopButton } from './HopButton.tsx';
import styles from './detail.module.css';

export function Breadcrumb({ ancestors, onHop }: { ancestors: WsOkrObjectiveDetail['ancestors']; onHop: (id: string) => void }): ReactNode {
  if (ancestors.length === 0) return null;
  return (
    <nav aria-label={GOALS.drawer.chain}>
      <ol className={styles.chain} role="list">
        {ancestors.map((goal, index) => (
          <li key={goal.id} className={styles.link}>
            {index === 0 ? null : <Icon name="chevron" direction="right" />}
            <HopButton id={goal.id} onHop={onHop}>
              {goal.title}
            </HopButton>
          </li>
        ))}
      </ol>
    </nav>
  );
}
