// The Key results tab: each key result with its progress, or the designed empty state with the one action (add the first,
// for someone who may). Opening a form, or a removal, is the drawer's to do; this only says which.
import type { WsOkrKeyResult, WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PanelEmpty } from '../components/PanelEmpty.tsx';
import { GOALS } from '../copy.ts';
import { FOCUS_KEYS } from './focus.ts';
import { KeyResultRow } from './KeyResultRow.tsx';
import styles from './detail.module.css';

export interface KeyResultActions {
  /** Starts the form for a new key result. */
  onAdd: () => void;
  onEdit: (kr: WsOkrKeyResult) => void;
  onUpdate: (kr: WsOkrKeyResult) => void;
  /** Asks to remove one; the drawer confirms. */
  onRemove: (kr: WsOkrKeyResult) => void;
}

export function KeyResultsPanel({ detail, actions }: { detail: WsOkrObjectiveDetail; actions: KeyResultActions }): ReactNode {
  const viewOnly = useViewOnly();
  const { can, keyResults } = detail;
  const add = can.addKeyResult ? (
    <Button size="sm" data-focus-key={FOCUS_KEYS.addKeyResult} onPress={actions.onAdd} {...viewOnlyProps(viewOnly)}>
      {GOALS.kr.add}
    </Button>
  ) : null;
  if (keyResults.length === 0) {
    return (
      <PanelEmpty title={GOALS.kr.empty.title} action={add}>
        {can.addKeyResult ? GOALS.kr.empty.bodyCan : GOALS.kr.empty.body}
      </PanelEmpty>
    );
  }
  return (
    <div className={styles.block}>
      <ul className={styles.krList} role="list">
        {keyResults.map((kr) => (
          <KeyResultRow key={kr.id} kr={kr} canEdit={can.edit} onEdit={() => actions.onEdit(kr)} onRemove={() => actions.onRemove(kr)} onUpdate={() => actions.onUpdate(kr)} />
        ))}
      </ul>
      {add === null ? null : <div>{add}</div>}
    </div>
  );
}
