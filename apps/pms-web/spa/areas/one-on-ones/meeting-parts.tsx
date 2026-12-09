// The meeting page's cards: the agenda, the action items and the two kinds of notes. Each one is read-only when the
// meeting no longer takes writes, or while an administrator views as someone, and shows its writes at once: a tick or a
// new order stands on screen until the page has been read again, and goes back with a message if the server refuses.
// An item that has moved on to the next meeting is history here: it shows where it went, and its copy there is the one
// to tick. An action item left open on a cancelled meeting can still be ticked off, so it never stays open for good.
import { WS_MEETINGS_ENDPOINTS, type WsMeeting, type WsMeetingItem, type WsMeetingNote, WS_MEETING_LIMITS } from '@pms/contracts/api';
import { Avatar, Button, Card, Checkbox, EmptyState, InlineMessage, Menu, type MenuAction, PlainText, ProgressBar, StatusChip, TextArea, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { formatDateTime } from '../../format.ts';
import { viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { ONE_ON_ONES } from './copy.ts';
import { isLate, shortDate } from './model.ts';
import styles from './one-on-ones.module.css';

const INVALIDATES = [['home']] as const;
type Meeting = WsMeeting['meeting'];

/** Who is who on this meeting, from the signed-in person's side. */
export interface Side {
  readonly me: string;
  readonly name: (personId: string) => string;
}

export const sideOf = (meeting: Meeting, me: string): Side => ({
  me,
  name: (id) => (id === meeting.organizer.id ? meeting.organizer.displayName : id === meeting.participant.id ? meeting.participant.displayName : ''),
});

interface CardProps {
  meeting: Meeting;
  side: Side;
  today: string;
  /** An administrator is viewing as someone: nothing can be changed. */
  viewOnly: boolean;
}

/** One row: the item's words, then what is known about it, with its menu at the end. */
function Row({ main, meta, menu, plain }: { main: ReactNode; meta: ReactNode; menu: ReactNode; plain: boolean }): ReactNode {
  return (
    <li className={styles.item}>
      <div className={styles.itemMain}>
        {main}
        <div className={styles.itemMeta} data-plain={plain}>
          {meta}
        </div>
      </div>
      {menu}
    </li>
  );
}

function doneChip(done: boolean, open: string, covered: string): ReactNode {
  return <StatusChip tone={done ? 'positive' : 'neutral'}>{done ? covered : open}</StatusChip>;
}

// ---------------------------------------------------------------------------------------------------------- agenda

export interface AgendaCardProps extends CardProps {
  items: readonly WsMeetingItem[];
  onEdit: (id: string) => void;
  onRemove: (item: WsMeetingItem) => void;
}

export function AgendaCard({ meeting, side, viewOnly, items, onEdit, onRemove }: AgendaCardProps): ReactNode {
  const words = ONE_ON_ONES.agenda;
  const editable = meeting.state === 'scheduled' && !viewOnly;
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [order, setOrder] = useState<readonly string[] | null>(null);
  // the last refusal of a tick or a move, held here: the mutation's own error is the latest call's, which a quick second
  // tick or move would clear before the person saw it
  const [refused, setRefused] = useState<{ readonly error: unknown; readonly what: 'tick' | 'order' } | null>(null);
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(false);

  const shown = items
    .map((item) => ({ ...item, done: ticks[item.id] ?? item.done }))
    .sort((a, b) => (order === null ? 0 : (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999)));
  const covered = shown.filter((item) => item.done).length;

  const toggle = useWrite(
    (api, v: { itemId: string; done: boolean }, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: meeting.id, itemId: v.itemId }, body: { done: v.done }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: INVALIDATES },
  );
  const reorder = useWrite(
    (api, itemIds: string[], idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-250'], { params: { id: meeting.id }, body: { itemIds }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: INVALIDATES },
  );
  const add = useWrite(
    (api, body: string, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-247'], { params: { id: meeting.id }, body: { kind: 'talking_point', text: body }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: () => {
        setText('');
        setChecked(false);
      },
    },
  );

  const tick = (item: WsMeetingItem, done: boolean): void => {
    setTicks((current) => ({ ...current, [item.id]: done }));
    setRefused(null);
    // `mutate`'s own callbacks fire for the latest call only, so a tick followed quickly by another would never clear
    void toggle
      .mutateAsync({ itemId: item.id, done })
      .catch((error: unknown) => setRefused({ error, what: 'tick' }))
      .finally(() => setTicks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== item.id))));
  };
  const move = (index: number, by: -1 | 1): void => {
    const ids = shown.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + by, 0, moved);
    setOrder(ids);
    setRefused(null);
    void reorder
      .mutateAsync(ids)
      .catch((error: unknown) => setRefused({ error, what: 'order' }))
      .finally(() => setOrder(null));
  };

  const trimmed = text.trim();
  const error = !checked ? undefined : trimmed === '' ? words.textRequired : trimmed.length > WS_MEETING_LIMITS.itemText ? words.textTooLong(WS_MEETING_LIMITS.itemText) : undefined;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setChecked(true);
    if (trimmed === '' || trimmed.length > WS_MEETING_LIMITS.itemText) return;
    add.mutate(trimmed);
  };
  const message =
    (refused === null ? null : refused.what === 'order' ? ONE_ON_ONES.items.reorderFailed : writeMessage(refused.error)) ?? writeMessage(add.error);

  return (
    <Card heading={words.title} className="motion-rise">
      <div className={styles.notes}>
        {shown.length > 0 ? <ProgressBar label={words.progress} value={(covered / shown.length) * 100} valueText={words.covered(covered, shown.length)} size="sm" /> : null}
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
        {shown.length === 0 ? (
          <EmptyState title={words.empty.title} headingLevel={3}>
            {editable ? words.empty.body : words.closed}
          </EmptyState>
        ) : (
          <ul className={styles.items} role="list">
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
                <Row
                  key={item.id}
                  plain={!live}
                  main={
                    live ? (
                      <Checkbox label={item.text} isSelected={item.done} onChange={(next) => tick(item, next)} />
                    ) : (
                      <span className={styles.cellRow}>
                        <span className={styles.itemText} data-done={item.done}>
                          {item.text}
                        </span>
                        {item.carriedForward ? <StatusChip>{words.movedOn}</StatusChip> : doneChip(item.done, words.open, words.done)}
                      </span>
                    )
                  }
                  meta={
                    <>
                      {item.carriedOver ? <StatusChip>{words.carried}</StatusChip> : null}
                      {mine ? null : <span>{words.addedBy(side.name(item.authorId))}</span>}
                    </>
                  }
                  menu={
                    live ? (
                      <Menu
                        label={ONE_ON_ONES.items.menu}
                        variant="quiet"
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
        )}
        {editable ? (
          <form className={styles.composer} onSubmit={submit} noValidate>
            <TextField
              label={words.add}
              description={words.addPlaceholder}
              value={text}
              onChange={setText}
              {...(error === undefined ? {} : { errorMessage: error })}
            />
            <Button type="submit" isPending={add.isPending} pendingLabel={words.adding} {...viewOnlyProps(viewOnly)}>
              {words.addButton}
            </Button>
          </form>
        ) : null}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------- action items

export interface ActionsCardProps extends CardProps {
  items: readonly WsMeetingItem[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onRemove: (item: WsMeetingItem) => void;
}

export function ActionsCard({ meeting, side, today, viewOnly, items, onAdd, onEdit, onRemove }: ActionsCardProps): ReactNode {
  const words = ONE_ON_ONES.items;
  // a cancelled meeting takes no new action items, but the open ones on it can still be ticked off
  const canAdd = meeting.state !== 'cancelled' && !viewOnly;
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  // the last refusal, held here: the mutation's own error is the latest call's, which a quick second tick would clear
  const [refused, setRefused] = useState<unknown>(null);
  const toggle = useWrite(
    (api, v: { itemId: string; done: boolean }, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: meeting.id, itemId: v.itemId }, body: { done: v.done }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: INVALIDATES },
  );
  const tick = (item: WsMeetingItem, done: boolean): void => {
    setTicks((current) => ({ ...current, [item.id]: done }));
    setRefused(null);
    // `mutate`'s own callbacks fire for the latest call only, so a tick followed quickly by another would never clear
    void toggle
      .mutateAsync({ itemId: item.id, done })
      .catch((error: unknown) => setRefused(error))
      .finally(() => setTicks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== item.id))));
  };
  const message = writeMessage(refused);
  const shown = items.map((item) => ({ ...item, done: ticks[item.id] ?? item.done }));

  return (
    <Card heading={words.actionsTitle} className="motion-rise">
      <div className={styles.notes}>
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
        {shown.length === 0 ? (
          <EmptyState title={words.actionsEmpty.title} headingLevel={3}>
            {words.actionsEmpty.body}
          </EmptyState>
        ) : (
          <ul className={styles.items} role="list">
            {shown.map((item) => {
              const mine = item.authorId === side.me;
              const live = !viewOnly && !item.carriedForward;
              const late = !item.carriedForward && isLate({ dueOn: item.dueOn, done: item.done }, today);
              const menu: MenuAction[] = [
                { id: 'edit', label: words.edit },
                { id: 'remove', label: words.remove, tone: 'danger', ...(mine ? {} : { disabledReason: words.onlyAuthor }) },
              ];
              return (
                <Row
                  key={item.id}
                  plain={!live}
                  main={
                    live ? (
                      <Checkbox label={item.text} isSelected={item.done} onChange={(next) => tick(item, next)} />
                    ) : (
                      <span className={styles.cellRow}>
                        <span className={styles.itemText} data-done={item.done}>
                          {item.text}
                        </span>
                        {item.carriedForward ? <StatusChip>{ONE_ON_ONES.agenda.movedOn}</StatusChip> : doneChip(item.done, ONE_ON_ONES.actions.open, ONE_ON_ONES.actions.done)}
                      </span>
                    )
                  }
                  meta={
                    <>
                      <span className={styles.cellRow}>
                        <Avatar name={side.name(item.ownerId ?? '')} size="sm" />
                        <span>{words.ownedBy(item.ownerId === side.me ? ONE_ON_ONES.actions.you : side.name(item.ownerId ?? ''))}</span>
                      </span>
                      <span>{item.dueOn === null ? words.noDue : words.dueOn(shortDate(item.dueOn, today))}</span>
                      {late ? <StatusChip tone="warning">{words.overdue}</StatusChip> : null}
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

// -------------------------------------------------------------------------------------------------------------- notes

export interface NotesCardProps extends CardProps {
  visibility: 'shared' | 'private';
  notes: readonly WsMeetingNote[];
}

/**
 * One person's note of one kind on a meeting. The shared card also shows what the other person wrote; the private
 * card never shows anyone's but the signed-in person's own. While an administrator views as someone, a private note is
 * not even asked for, and the card says so.
 */
export function NotesCard({ meeting, side, viewOnly, visibility, notes }: NotesCardProps): ReactNode {
  const words = ONE_ON_ONES.notes;
  const isPrivate = visibility === 'private';
  const mine = notes.find((note) => note.authorId === side.me && note.visibility === visibility);
  const theirs = isPrivate ? [] : notes.filter((note) => note.visibility === 'shared' && note.authorId !== side.me);
  const editable = meeting.state !== 'cancelled' && !viewOnly;
  const saved = mine?.body ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved;
  const dirty = draft !== null && draft.trim() !== saved;
  const tooLong = text.trim().length > WS_MEETING_LIMITS.noteBody;

  const save = useWrite(
    (api, body: string, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-251'], { params: { id: meeting.id }, body: { visibility, body }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: (_answer, body) => {
        setDraft(null);
        toast.success(body === '' ? words.clearedToast : words.savedToast);
      },
    },
  );
  const statusId = `notes-status-${visibility}`;
  const message = writeMessage(save.error);

  return (
    <Card heading={isPrivate ? words.privateTitle : words.sharedTitle} description={isPrivate ? words.privateHelp : words.sharedHelp} className="motion-rise">
      <div className={styles.notes}>
        {isPrivate && viewOnly ? (
          <InlineMessage variant="locked">{ONE_ON_ONES.meeting.privateHidden}</InlineMessage>
        ) : editable ? (
          <>
            <TextArea
              label={isPrivate ? words.yoursPrivate : words.yours}
              value={text}
              onChange={setDraft}
            />
            <div className={styles.noteSave}>
              <Button
                isPending={save.isPending}
                pendingLabel={words.saving}
                {...(dirty && !tooLong ? {} : { disabledReasonId: statusId })}
                onPress={() => save.mutate(text.trim())}
              >
                {words.save}
              </Button>
              <span id={statusId} className={styles.note}>
                {tooLong ? words.tooLong(WS_MEETING_LIMITS.noteBody) : dirty ? words.unsaved : words.saved}
              </span>
            </div>
            {message ? (
              <InlineMessage variant="error" live>
                {message}
              </InlineMessage>
            ) : null}
          </>
        ) : mine ? (
          <PlainText text={mine.body} />
        ) : (
          <p className={styles.note}>{meeting.state === 'cancelled' ? words.readOnly : words.none}</p>
        )}
        {theirs.map((note) => (
          <div key={note.id} className={styles.theirs}>
            <p className={styles.name}>{words.theirs(side.name(note.authorId))}</p>
            <PlainText text={note.body} />
            <p className={styles.note}>{words.updated(formatDateTime(note.updatedAt))}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
