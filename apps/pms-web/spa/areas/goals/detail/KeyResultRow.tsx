// One key result in the drawer: its title and who, when and how much, its menu (edit, remove), its bar with the figures as
// text, its latest status, and the button that posts progress. The progress button is named for its key result; the menu's
// trigger is the kit's, which takes only visible words, so it reads "Actions" on every row.
import type { WsOkrKeyResult } from '@pms/contracts/api';
import { Button, Menu, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { BAR_TONE, LatestStatus } from '../components/chips.tsx';
import { Muted, Name, Words } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { formatCount, formatValue, shortDate, updatedOn } from '../model.ts';
import { FOCUS_KEYS } from './focus.ts';
import styles from './detail.module.css';

export interface KeyResultRowProps {
  kr: WsOkrKeyResult;
  /** The person may edit or remove key results on this goal. */
  canEdit: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onUpdate: () => void;
}

export function KeyResultRow({ kr, canEdit, onEdit, onRemove, onUpdate }: KeyResultRowProps): ReactNode {
  const viewOnly = useViewOnly();
  // while viewing as someone every item says why it can't be chosen (the server would refuse the write)
  const lock = viewOnly ? { disabledReason: GOALS.viewOnly } : {};
  return (
    <li className={styles.kr}>
      <div className={styles.krHead}>
        <Words>
          <Name>{kr.title}</Name>
          <Muted>{GOALS.kr.line(kr.owner.displayName, kr.dueOn === null ? null : shortDate(kr.dueOn), formatCount(kr.weight))}</Muted>
        </Words>
        {canEdit ? (
          <Menu
            label={GOALS.kr.menu}
            accessibleName={GOALS.kr.menuLabel(kr.title)}
            variant="quiet"
            size="sm"
            align="end"
            items={[
              { id: 'edit', label: GOALS.kr.edit, ...lock },
              { id: 'remove', label: GOALS.kr.remove, tone: 'danger', ...lock },
            ]}
            onAction={(action) => (action === 'edit' ? onEdit() : onRemove())}
          />
        ) : null}
      </div>
      <ProgressBar
        label={kr.title}
        hideLabel
        value={kr.progress}
        valueText={GOALS.kr.valueText(formatValue(kr.metric, kr.unit, kr.currentValue), formatValue(kr.metric, kr.unit, kr.targetValue))}
        tone={kr.status === null ? 'accent' : BAR_TONE[kr.status]}
      />
      <div className={styles.krFoot}>
        <span className={styles.chips}>
          <LatestStatus status={kr.status} />
          {kr.lastUpdatedAt === null ? null : <Muted>{GOALS.kr.updatedOn(updatedOn(kr.lastUpdatedAt))}</Muted>}
        </span>
        {kr.canUpdate ? (
          <Button size="sm" variant="quiet" aria-label={GOALS.kr.updateLabel(kr.title)} data-focus-key={FOCUS_KEYS.update(kr.id)} onPress={onUpdate} {...viewOnlyProps(viewOnly)}>
            {GOALS.kr.update}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
