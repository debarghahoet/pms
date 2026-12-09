// The meeting page: its agenda, action items and notes, with Complete, Move and Cancel. A meeting is a page, not a
// panel, because people write in it (docs/design/dashboard-ux-analysis.md section 5). Its overlays share one query key,
// `do`: `complete`, `reschedule`, `cancel`, `action` (a new action item), `item:<id>` (edit one) or `remove:<id>`
// (remove one), so the URL opens each directly, Back closes it, and never two at once. An address for something the
// person may not do (an item that is not theirs to remove, a closed agenda) opens nothing. An administrator who is not one of the two people gets the header and nothing more.
import {
  WS_MEETING_LIMITS,
  WS_MEETINGS_ENDPOINTS,
  type WsMeeting,
  type WsMeetingCadence,
  type WsMeetingItem,
  type WsMeetingOutcome,
  type WsMeetingScope,
} from '@pms/contracts/api';
import { Button, Card, DateInput, Dialog, InlineMessage, Link, Menu, Radio, RadioGroup, Select, SelectItem, SummaryList, TextField, toast } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { isBusinessDate, istToday } from '../../format.ts';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { ONE_ON_ONES } from './copy.ts';
import { useResetOnOpen } from './form.ts';
import { isDayFrom, meetingHref, otherPerson, parseTime, shortDate } from './model.ts';
import { ActionsCard, AgendaCard, NotesCard, sideOf, type Side } from './meeting-parts.tsx';
import styles from './one-on-ones.module.css';
import { StateChip, whenOf } from './parts.tsx';

const meetingApi = getRouteApi('/signed-in/one-on-ones/meetings/$id');
const INVALIDATES = [['home']] as const;
type Meeting = WsMeeting['meeting'];

export function MeetingPage(): ReactNode {
  const { data, outOfDate } = meetingApi.useLoaderData();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('do');
  const [today] = useState(istToday);

  if (data === null) {
    return (
      <Page title={ONE_ON_ONES.meeting.title} back={{ href: '/one-on-ones', label: ONE_ON_ONES.meeting.back }}>
        <PageError>{ONE_ON_ONES.meeting.failed}</PageError>
      </Page>
    );
  }

  const { meeting, content } = data;
  const words = ONE_ON_ONES.meeting;
  const me = session.person.id;
  const side = sideOf(meeting, me);
  const participant = meeting.access === 'participant';
  const other = otherPerson(meeting, me);
  const canChange = participant && meeting.state === 'scheduled';
  const doing = overlay.value;
  const itemAt = (prefix: string): WsMeetingItem | undefined =>
    doing?.startsWith(prefix) ? [...(content?.agenda ?? []), ...(content?.actions ?? [])].find((item) => item.id === doing.slice(prefix.length)) : undefined;
  // what the server would take: a talking point while the agenda is open, an action item that has not moved on; the words
  // of either by their author only
  const writable = (item: WsMeetingItem): boolean => (item.kind === 'talking_point' ? meeting.state === 'scheduled' : !item.carriedForward);
  const editing = itemAt('item:');
  const found = editing !== undefined && writable(editing) && (editing.kind === 'action_item' || editing.authorId === me) ? editing : undefined;
  const removal = itemAt('remove:');
  const removing = removal !== undefined && writable(removal) && removal.authorId === me ? removal : null;
  const repeats = meeting.cadence !== 'none';

  return (
    <Page
      title={participant ? words.with(other.displayName) : words.between(meeting.organizer.displayName, meeting.participant.displayName)}
      back={{ href: '/one-on-ones', label: words.back }}
      status={<StateChip meeting={meeting} today={today} />}
      meta={[words.when(shortDate(meeting.scheduledOn, today), meeting.startTime === null ? null : ONE_ON_ONES.time(meeting.startTime)), repeats ? words.repeatsEvery[meeting.cadence as Exclude<WsMeetingCadence, 'none'>] : null]
        .filter((part): part is string => part !== null)
        .join(' · ')}
      actions={
        canChange ? (
          <>
            {viewOnly ? null : (
              <Menu
                label={words.more}
                align="end"
                items={[
                  { id: 'reschedule', label: words.reschedule },
                  { id: 'cancel', label: words.cancel, tone: 'danger' },
                ]}
                onAction={(id) => overlay.open(id)}
              />
            )}
            <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => overlay.open('complete')}>
              {words.complete}
            </Button>
          </>
        ) : undefined
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      {content === null ? (
        <AdminView meeting={meeting} today={today} />
      ) : (
        <div className={styles.stack}>
          {content.previous !== null || content.next !== null ? (
            <nav className={styles.series} aria-label={words.seriesLabel}>
              {content.previous !== null ? (
                <Link variant="back" href={meetingHref(content.previous.id)}>
                  {words.previous(shortDate(content.previous.scheduledOn, today))}
                </Link>
              ) : (
                <span />
              )}
              {content.next !== null ? (
                <Link variant="standalone" href={meetingHref(content.next.id)} goTo>
                  {words.next(shortDate(content.next.scheduledOn, today))}
                </Link>
              ) : null}
            </nav>
          ) : null}
          <div className={styles.columns}>
            <div className={styles.column}>
              <AgendaCard
                meeting={meeting}
                side={side}
                today={today}
                viewOnly={viewOnly}
                items={content.agenda}
                onEdit={(id) => overlay.open(`item:${id}`)}
                onRemove={(item) => overlay.open(`remove:${item.id}`)}
              />
              <ActionsCard
                meeting={meeting}
                side={side}
                today={today}
                viewOnly={viewOnly}
                items={content.actions}
                onAdd={() => overlay.open('action')}
                onEdit={(id) => overlay.open(`item:${id}`)}
                onRemove={(item) => overlay.open(`remove:${item.id}`)}
              />
            </div>
            <div className={styles.column}>
              <NotesCard meeting={meeting} side={side} today={today} viewOnly={viewOnly} visibility="shared" notes={content.notes} />
              <NotesCard meeting={meeting} side={side} today={today} viewOnly={viewOnly} visibility="private" notes={content.notes} />
            </div>
          </div>
        </div>
      )}
      {participant && !viewOnly ? (
        <>
          <CompleteDialog meeting={meeting} content={content} isOpen={doing === 'complete' && canChange} onOpenChange={overlay.onOpenChange} onDone={overlay.close} today={today} />
          <RescheduleDialog meeting={meeting} isOpen={doing === 'reschedule' && canChange} onOpenChange={overlay.onOpenChange} onDone={overlay.close} today={today} />
          <CancelDialog meeting={meeting} isOpen={doing === 'cancel' && canChange} onOpenChange={overlay.onOpenChange} onDone={overlay.close} today={today} />
          <ItemDialog
            meeting={meeting}
            side={side}
            item={found}
            isOpen={(doing === 'action' && meeting.state !== 'cancelled') || found !== undefined}
            onOpenChange={overlay.onOpenChange}
            onDone={overlay.close}
          />
          <RemoveDialog meeting={meeting} item={removing} onClose={overlay.close} />
        </>
      ) : null}
    </Page>
  );
}

/** What an administrator sees of a meeting they are not in: who, when and which state, and a line saying why that is all. */
function AdminView({ meeting, today }: { meeting: Meeting; today: string }): ReactNode {
  const words = ONE_ON_ONES;
  return (
    <div className={styles.stack}>
      <InlineMessage variant="locked">{words.meeting.adminLocked}</InlineMessage>
      <Card heading={words.meeting.title}>
        <SummaryList
          items={[
            { term: words.list.columns.between, value: words.list.and(meeting.organizer.displayName, meeting.participant.displayName) },
            { term: words.list.columns.when, value: whenOf(meeting, today) },
            { term: words.list.columns.repeats, value: words.cadence[meeting.cadence] },
            { term: words.list.columns.status, value: <StateChip meeting={meeting} today={today} /> },
          ]}
        />
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------ the dialogs

interface DialogProps {
  meeting: Meeting;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Closes the overlay after a write: Back, to the page the dialog was opened over. */
  onDone: () => void;
  today: string;
}

function CompleteDialog({ meeting, content, isOpen, onOpenChange, onDone }: DialogProps & { content: WsMeeting['content'] }): ReactNode {
  const words = ONE_ON_ONES.completeDialog;
  const open = meeting.open ?? { talkingPoints: 0, actionItems: 0 };
  const repeats = meeting.cadence !== 'none';
  const waiting = content?.next?.state === 'scheduled' ? content.next.scheduledOn : null;
  const save = useWrite(
    (api, _: undefined, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-246'], { params: { id: meeting.id }, body: {}, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: (outcome: WsMeetingOutcome) => {
        const carried = outcome.carried.talkingPoints + outcome.carried.actionItems;
        toast.success(words.completed, outcome.next === null ? {} : { description: words.completedNext(shortDate(outcome.next.scheduledOn, istToday()), carried) });
        onDone();
      },
    },
  );
  const message = writeMessage(save.error);
  const carrying = repeats && open.talkingPoints + open.actionItems > 0;
  return (
    <Dialog
      variant="confirm"
      title={words.title}
      description={[words.body, repeats ? (carrying ? words.carry(open.talkingPoints, open.actionItems, waiting === null ? null : shortDate(waiting, istToday())) : words.nothingOpen) : null].filter(Boolean).join(' ')}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.submitting} onPress={() => save.mutate(undefined)}>
            {words.submit}
          </Button>
        </>
      }
    >
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
    </Dialog>
  );
}

function ScopeChoice({ value, onChange, labels }: { value: WsMeetingScope; onChange: (scope: WsMeetingScope) => void; labels: { thisOnly: string; thisOnlyHelp?: string; following: string; followingHelp?: string; group: string } }): ReactNode {
  return (
    <RadioGroup label={labels.group} layout="stacked" value={value} onChange={(next) => onChange(next === 'following' ? 'following' : 'this')}>
      <Radio value="this" {...(labels.thisOnlyHelp === undefined ? {} : { description: labels.thisOnlyHelp })}>
        {labels.thisOnly}
      </Radio>
      <Radio value="following" {...(labels.followingHelp === undefined ? {} : { description: labels.followingHelp })}>
        {labels.following}
      </Radio>
    </RadioGroup>
  );
}

function RescheduleDialog({ meeting, isOpen, onOpenChange, onDone, today }: DialogProps): ReactNode {
  const words = ONE_ON_ONES.reschedule;
  const repeats = meeting.cadence !== 'none';
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ date: meeting.scheduledOn < today ? today : meeting.scheduledOn, time: meeting.startTime ?? '', scope: 'this' as WsMeetingScope, checked: false }));
  const save = useWrite(
    (api, body: { scheduledOn: string; startTime: string | null; scope: WsMeetingScope }, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-244'], { params: { id: meeting.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: (outcome: WsMeetingOutcome, body) => {
        toast.success(words.moved, outcome.next !== null && repeats && body.scope === 'this' ? { description: words.movedNext(shortDate(outcome.next.scheduledOn, istToday())) } : {});
        onDone();
      },
    },
  );
  const time = parseTime(form.time);
  const dateError = form.checked && !isDayFrom(form.date, today) ? ONE_ON_ONES.schedule_dialog.dateInvalid : undefined;
  const timeError = form.checked && time === null ? ONE_ON_ONES.schedule_dialog.timeInvalid : undefined;
  const message = writeMessage(save.error);
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (!isDayFrom(form.date, today) || time === null) return;
    save.mutate({ scheduledOn: form.date, startTime: time === '' ? null : time, scope: repeats ? form.scope : 'this' });
  };
  return (
    <Dialog
      variant="form"
      title={words.title}
      description={words.description}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{words.cancel}</Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.submitting} onPress={submit}>
            {words.submit}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        <div className={styles.pair}>
          <DateInput
            label={words.date}
            value={form.date}
            onChange={(date) => setForm((current) => ({ ...current, date }))}
            min={today}
            description={ONE_ON_ONES.schedule_dialog.dateHelp}
            {...(dateError === undefined ? {} : { errorMessage: dateError })}
          />
          <TextField
            label={ONE_ON_ONES.schedule_dialog.time}
            description={ONE_ON_ONES.schedule_dialog.timeHelp}
            value={form.time}
            onChange={(next) => setForm((current) => ({ ...current, time: next }))}
            {...(timeError === undefined ? {} : { errorMessage: timeError })}
          />
        </div>
        {repeats ? (
          <ScopeChoice
            value={form.scope}
            onChange={(scope) => setForm((current) => ({ ...current, scope }))}
            labels={{ group: words.scope, thisOnly: words.thisOnly, thisOnlyHelp: words.thisOnlyHelp, following: words.following, followingHelp: words.followingHelp }}
          />
        ) : null}
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
      </div>
    </Dialog>
  );
}

function CancelDialog({ meeting, isOpen, onOpenChange, onDone }: DialogProps): ReactNode {
  const words = ONE_ON_ONES.cancelDialog;
  const repeats = meeting.cadence !== 'none';
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ scope: 'this' as WsMeetingScope }));
  const save = useWrite(
    (api, scope: WsMeetingScope, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-245'], { params: { id: meeting.id }, body: { scope }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: (outcome: WsMeetingOutcome, scope) => {
        toast.success(
          words.cancelled,
          !repeats ? {} : outcome.next !== null ? { description: words.skipped(shortDate(outcome.next.scheduledOn, istToday())) } : scope === 'following' ? { description: words.ended } : {},
        );
        onDone();
      },
    },
  );
  const message = writeMessage(save.error);
  return (
    <Dialog
      variant="confirm"
      title={words.title}
      description={repeats ? words.bodySeries : words.body}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.keep}
          </Button>
          <Button variant="danger" isPending={save.isPending} pendingLabel={words.submitting} onPress={() => save.mutate(repeats ? form.scope : 'this')}>
            {words.submit}
          </Button>
        </>
      }
    >
      {repeats ? (
        <ScopeChoice value={form.scope} onChange={(scope) => setForm({ scope })} labels={{ group: ONE_ON_ONES.reschedule.scope, thisOnly: words.thisOnly, following: words.following }} />
      ) : null}
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
    </Dialog>
  );
}

/** A new action item, or the edit of an item: its owner and due date by either person, its words by their author. */
function ItemDialog({ meeting, side, item, isOpen, onOpenChange, onDone }: Pick<DialogProps, 'meeting' | 'isOpen' | 'onOpenChange' | 'onDone'> & { side: Side; item: WsMeetingItem | undefined }): ReactNode {
  const words = ONE_ON_ONES.items;
  const isPoint = item?.kind === 'talking_point';
  const mine = item === undefined || item.authorId === side.me;
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ text: item?.text ?? '', owner: item?.ownerId ?? side.me, due: item?.dueOn ?? '', checked: false }));
  const owners = [
    { id: side.me, name: ONE_ON_ONES.actions.you },
    ...[meeting.organizer, meeting.participant].filter((person) => person.id !== side.me).map((person) => ({ id: person.id, name: person.displayName })),
  ];
  const save = useWrite(
    (api, v: { text: string; owner: string; due: string }, idempotencyKey) => {
      const dueOn = v.due === '' ? null : v.due;
      if (item === undefined) {
        return api
          .request(WS_MEETINGS_ENDPOINTS['API-247'], { params: { id: meeting.id }, body: { kind: 'action_item', text: v.text, ownerId: v.owner, dueOn }, idempotencyKey })
          .then((answer) => answer.data);
      }
      const body: { text?: string; ownerId?: string; dueOn?: string | null } = {};
      if (mine && v.text !== item.text) body.text = v.text;
      if (!isPoint && v.owner !== item.ownerId) body.ownerId = v.owner;
      if (!isPoint && dueOn !== item.dueOn) body.dueOn = dueOn;
      // nothing changed: nothing to send
      if (Object.keys(body).length === 0) return Promise.resolve(item);
      return api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: meeting.id, itemId: item.id }, body, idempotencyKey }).then((answer) => answer.data);
    },
    {
      invalidates: INVALIDATES,
      onDone: () => {
        toast.success(item === undefined ? words.actionAdded : words.saved);
        onDone();
      },
    },
  );
  const trimmed = form.text.trim();
  const fields = invalidFields(save.error);
  const tooLong = trimmed.length > WS_MEETING_LIMITS.itemText;
  const textError = !form.checked ? undefined : trimmed === '' ? words.textRequired : tooLong ? ONE_ON_ONES.agenda.textTooLong(WS_MEETING_LIMITS.itemText) : undefined;
  const dueError = (form.due !== '' && !isBusinessDate(form.due)) || fields.includes('dueOn') ? words.dueInvalid : undefined;
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (trimmed === '' || tooLong || dueError !== undefined) return;
    save.mutate({ text: trimmed, owner: form.owner, due: form.due });
  };
  const message = writeMessage(save.error);
  return (
    <Dialog
      variant="form"
      title={item === undefined ? words.addAction : isPoint ? words.editPointTitle : words.editTitle}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{words.cancel}</Button>
          <Button variant="primary" isPending={save.isPending} pendingLabel={words.saving} onPress={submit}>
            {item === undefined ? words.addAction : isPoint ? words.savePoint : words.save}
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        {mine ? (
          <TextField
            label={isPoint ? words.editPoint : words.text}
            value={form.text}
            onChange={(text) => setForm((current) => ({ ...current, text }))}
            autoFocus
            {...(textError === undefined ? {} : { errorMessage: textError })}
          />
        ) : (
          <p className={styles.itemText}>{item?.text}</p>
        )}
        {isPoint ? null : (
          <div className={styles.pair}>
            <Select<{ id: string; name: string }>
              label={words.owner}
              items={owners}
              value={form.owner}
              onChange={(key) => setForm((current) => ({ ...current, owner: String(key) }))}
            >
              {(option) => <SelectItem id={option.id}>{option.name}</SelectItem>}
            </Select>
            <DateInput
              label={`${words.due} (IST)`}
              value={form.due}
              onChange={(due) => setForm((current) => ({ ...current, due }))}
              description={words.dueHelp}
              {...(dueError === undefined ? {} : { errorMessage: dueError })}
            />
          </div>
        )}
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
      </div>
    </Dialog>
  );
}

function RemoveDialog({ meeting, item, onClose }: { meeting: Meeting; item: WsMeetingItem | null; onClose: () => void }): ReactNode {
  const words = ONE_ON_ONES.items;
  const save = useWrite(
    (api, itemId: string, idempotencyKey) => api.request(WS_MEETINGS_ENDPOINTS['API-249'], { params: { id: meeting.id, itemId }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: INVALIDATES,
      onDone: () => {
        toast.success(words.removed);
        onClose();
      },
    },
  );
  const message = writeMessage(save.error);
  return (
    <Dialog
      variant="confirm"
      title={item === null ? words.remove : words.removeTitle(item.text)}
      description={words.removeBody(item?.carriedOver ?? false)}
      isOpen={item !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.removeKeep}
          </Button>
          <Button variant="danger" isPending={save.isPending} pendingLabel={words.removing} onPress={() => (item === null ? undefined : save.mutate(item.id))}>
            {words.removeConfirm}
          </Button>
        </>
      }
    >
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
    </Dialog>
  );
}

