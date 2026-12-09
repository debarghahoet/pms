// The meeting's action items: each with its owner and due date, a menu on each, and the button that adds one. A
// cancelled meeting takes no new ones, but its open ones can still be ticked off, so none stays open for good. An item
// that has moved on to the next meeting is history here: its copy there is the one to tick.
import type { WsMeetingItem } from '@pms/contracts/api';
import { Avatar, Button, Card, EmptyState, Menu, type MenuAction, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { ItemLine } from '../components/ItemLine.tsx';
import { useTickItem } from '../components/useTickItem.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { isLate, type Meeting, type Side, shortDate } from '../model.ts';
import styles from './meeting.module.css';
import { StateChip } from '../../../shared/status/StateChip.tsx';

export interface ActionsCardProps {
  meeting: Meeting;
  side: Side;
  today: string;
  /** An administrator is viewing as someone: nothing can be changed. */
  viewOnly: boolean;
  items: readonly WsMeetingItem[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onRemove: (item: WsMeetingItem) => void;
}

export function ActionsCard({ meeting, side, today, viewOnly, items, onAdd, onEdit, onRemove }: ActionsCardProps): ReactNode {
  const words = ONE_ON_ONES.items;
  const canAdd = meeting.state !== 'cancelled' && !viewOnly;
  const ticks = useTickItem();
  return (
    <Card heading={words.actionsTitle} className="motion-rise">
      <div className={styles.body}>
        <WriteError message={writeMessage(ticks.refusal)} />
        {items.length === 0 ? (
          <EmptyState title={words.actionsEmpty.title} headingLevel={3}>
            {words.actionsEmpty.body}
          </EmptyState>
        ) : (
          <ul className={layout.items} role="list">
            {items.map((item) => {
              const mine = item.authorId === side.me;
              const live = !viewOnly && !item.carriedForward;
              const done = ticks.isDone(item.id, item.done);
              const late = !item.carriedForward && isLate({ dueOn: item.dueOn, done }, today);
              const menu: MenuAction[] = [
                { id: 'edit', label: words.edit },
                { id: 'remove', label: words.remove, tone: 'danger', ...(mine ? {} : { disabledReason: words.onlyAuthor }) },
              ];
              return (
                <ItemLine
                  key={item.id}
                  text={item.text}
                  done={done}
                  live={live}
                  movedOn={item.carriedForward}
                  onTick={(next) => ticks.tick({ meetingId: meeting.id, itemId: item.id }, next)}
                  statusWords={{ open: ONE_ON_ONES.actions.open, done: ONE_ON_ONES.actions.done }}
                  meta={
                    <>
                      <span className={layout.cellRow}>
                        <Avatar name={side.name(item.ownerId ?? '')} size="sm" />
                        <span>{words.ownedBy(item.ownerId === side.me ? ONE_ON_ONES.actions.you : side.name(item.ownerId ?? ''))}</span>
                      </span>
                      <span>{item.dueOn === null ? words.noDue : words.dueOn(shortDate(item.dueOn, today))}</span>
                      {late ? <StateChip kind="meeting" state="action_overdue">{words.overdue}</StateChip> : null}
                      {item.carriedOver ? <StatusChip>{ONE_ON_ONES.agenda.carried}</StatusChip> : null}
                    </>
                  }
                  menu={
                    live ? (
                      <Menu
                        label={words.menu}
                        variant="quiet"
                        size="sm"
                        align="end"
                        items={menu}
                        onAction={(id) => {
                          if (id === 'edit') onEdit(item.id);
                          else onRemove(item);
                        }}
                      />
                    ) : null
                  }
                />
              );
            })}
          </ul>
        )}
        {canAdd ? (
          <div>
            <Button onPress={onAdd}>{words.addAction}</Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
