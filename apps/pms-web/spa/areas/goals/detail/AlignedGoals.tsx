// The goals aligned under this one, each opening in place of it, and the way to add one (for someone who may). A list
// under its own heading, one level under the drawer's title.
import type { WsOkrLevel, WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { StatusPill } from '../components/chips.tsx';
import { Muted, Words } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { Block } from './Block.tsx';
import { HopButton } from './HopButton.tsx';
import styles from './detail.module.css';

export interface AlignedGoalsProps {
  detail: WsOkrObjectiveDetail;
  onHop: (id: string) => void;
  /** Starts a new goal aligned under this one, at `level`. */
  onAlign: (parentId: string, level: Extract<WsOkrLevel, 'department' | 'individual'>) => void;
}

export function AlignedGoals({ detail, onHop, onAlign }: AlignedGoalsProps): ReactNode {
  const viewOnly = useViewOnly();
  const { objective, children, can } = detail;
  return (
    <Block title={GOALS.drawer.children.title}>
      {children.length === 0 ? (
        <Muted as="p">{GOALS.drawer.children.none}</Muted>
      ) : (
        <ul className={styles.children} role="list">
          {children.map((child) => (
            <li key={child.id} className={styles.child}>
              <Words>
                <HopButton id={child.id} onHop={onHop}>
                  {child.title}
                </HopButton>
                <Muted>{GOALS.drawer.childLine(child.owner.displayName, child.progress)}</Muted>
              </Words>
              <StatusPill status={child.status} />
            </li>
          ))}
        </ul>
      )}
      {can.alignChild ? (
        <div>
          <Button size="sm" onPress={() => onAlign(objective.id, objective.level === 'company' ? 'department' : 'individual')} {...viewOnlyProps(viewOnly)}>
            {GOALS.drawer.children.add}
          </Button>
        </div>
      ) : null}
    </Block>
  );
}
