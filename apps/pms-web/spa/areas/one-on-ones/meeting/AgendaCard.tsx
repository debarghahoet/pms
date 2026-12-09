// The talking points: a progress bar of how many are covered, the list with a menu on each, and the row that adds one.
// Ticks and moves show at once and stand until the page has been read again; a refusal puts them back with a message.
// Read-only when the meeting no longer takes writes, or while an administrator views as someone.
import type { WsMeetingItem } from '@pms/contracts/api';
import { Button, Card, EmptyCard, Menu, type MenuAction, ProgressBar, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { ItemLine } from '../components/ItemLine.tsx';
import { useTickItem } from '../components/useTickItem.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import type { Meeting, Side } from '../model.ts';
import { useReorderAgenda } from '../mutations.ts';
import styles from './meeting.module.css';

export interface AgendaCardProps {
  meeting: Meeting;
  side: Side;
  /** An administrator is viewing as someone: nothing can be changed. */
  viewOnly: boolean;
  items: readonly WsMeetingItem[];
  onEdit: (id: string) => void;
  onRemove: (item: WsMeetingItem) => void;
  /** Opens the dialog that adds a talking point. */
  onAdd: () => void;
}

export function AgendaCard({ meeting, side, viewOnly, items, onEdit, onRemove, onAdd }: AgendaCardProps): ReactNode {
  const words = ONE_ON_ONES.agenda;
  const editable = meeting.state === 'scheduled' && !viewOnly;
  const [order, setOrder] = useState<readonly string[] | null>(null);
  // a refused move is held here, as a refused tick is by the hook: the last of either is the one said
  const [orderRefused, setOrderRefused] = useState(false);
  const ticks = useTickItem(() => setOrderRefused(false));
  const reorder = useReorderAgenda(meeting.id, {
    onDone: () => {
      toast.success(ONE_ON_ONES.items.reordered);
    },
  });

  const shown = items
    .map((item) => ({ ...item, done: ticks.isDone(item.id, item.done) }))
    .sort((a, b) => (order === null ? 0 : (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999)));
  const covered = shown.filter((item) => item.done).length;

  const move = (index: number, by: -1 | 1): void => {
    const ids = shown.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + by, 0, moved);
    setOrder(ids);
    setOrderRefused(false);
    ticks.clearRefusal();
    // `mutate`'s own callbacks fire for the latest call only, so a move followed quickly by another would never clear
    void reorder
      .mutateAsync(ids)
      .catch(() => setOrderRefused(true))
      .finally(() => setOrder(null));
  };
  const message = orderRefused ? ONE_ON_ONES.items.reorderFailed : writeMessage(ticks.refusal);

  if (shown.length === 0)
    return (
      <EmptyCard
        heading={words.title}
        info={words.info}
        icon="message"
        message={editable ? words.empty.body : words.closed}
        {...(editable ? { action: { label: words.addButton, onPress: onAdd } } : {})}
      />
    );
  return (
    <Card
      as="section"
      fixed
      padding="sm"
      className="motion-rise"
      icon="message"
      heading={words.title}
      info={words.info}
      {...(editable ? { footer: <Button variant="quiet" size="sm" onPress={onAdd}>{words.addButton}</Button> } : {})}
    >
      <div className={styles.body}>
        <ProgressBar label={words.progress} value={(covered / shown.length) * 100} valueText={words.covered(covered, shown.length)} size="sm" />
        <WriteError message={message} />
        <ul className={layout.items} role="list">
          {shown.map((item, index) => {
            const mine = item.authorId === side.me;
            const live = editable && !item.carriedForward;
            const menu: MenuAction[] = [
              { id: 'up', label: ONE_ON_ONES.items.moveUp, ...(index === 0 ? { disabledReason: ONE_ON_ONES.items.first } : {}) },
              { id: 'down', label: ONE_ON_ONES.items.moveDown, ...(index === shown.length - 1 ? { disabledReason: ONE_ON_ONES.items.last } : {}) },
              { id: 'edit', label: ONE_ON_ONES.items.edit, ...(mine ? {} : { disabledReason: ONE_ON_ONES.items.onlyAuthor }) },
              { id: 'remove', label: ONE_ON_ONES.items.remove, tone: 'danger', ...(mine ? {} : { disabledReason: ONE_ON_ONES.items.onlyAuthor }) },
            ];
            return (
              <ItemLine
                  key={item.id}
                  text={item.text}
                  done={item.done}
                  live={live}
                  movedOn={item.carriedForward}
                  onTick={(done) => ticks.tick({ meetingId: meeting.id, itemId: item.id }, done)}
                  statusWords={{ open: words.open, done: words.done }}
                  meta={
                    <>
                      {item.carriedOver ? <span>{words.carried}</span> : null}
                      {mine ? null : <span>{words.addedBy(side.name(item.authorId))}</span>}
                    </>
                  }
                  menu={
                    live ? (
                      <Menu
                        kind="more"
                        label={ONE_ON_ONES.items.menu}
                        accessibleName={`${ONE_ON_ONES.items.menu}: ${item.text}`}
                        size="sm"
                        align="end"
                        items={menu}
                        onAction={(id) => {
                          if (id === 'up') move(index, -1);
                          else if (id === 'down') move(index, 1);
                          else if (id === 'edit') onEdit(item.id);
                          else onRemove(item);
                        }}
                      />
                    ) : null
                  }
                />
              );
          })}
        </ul>
      </div>
    </Card>
  );
}
