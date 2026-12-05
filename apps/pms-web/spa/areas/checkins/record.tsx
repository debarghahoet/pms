// SCR-05, the check-in record and its acknowledgement (09 SCR-05, W-04): the shared version, locked, for everyone the
// policy shows it to; the subject acknowledges it, with an optional note (D83). At its address the author's draft is
// the editor (SCR-04), which becomes this page in place on submit.
import { RECORD_ENDPOINTS, type RecordFull, type RecordVersion, type RecordView as RecordViewData } from '@pms/contracts/api';
import { Button, InlineMessage, Link, PageHeader, PlainText, TextArea, announce } from '@pms/ui';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { daysBetween, formatDate, formatDateTime, istDateOf, istToday } from '../../format.ts';
import { NotFoundPage } from '../../routing/outcomes.tsx';
import styles from './checkins.module.css';
import { ACKNOWLEDGE, AMEND_REASON_WORDS, CHECKIN, EDITOR, MESSAGES, RECORD, VERSIONS } from './copy.ts';
import { Editor } from './editor.tsx';
import { ACK_NOTE_MAX, FIELD_IDS, editorModel, nameFor, ownerOf, visibleToParts } from './model.ts';
import { ItemList, type Refusal, RefusalDialog, SubmittedChip, VisibleToLine, focusField, refusalOf } from './parts.tsx';
import { CHECKIN_KEYS, recordQuery } from './queries.ts';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

type Person = { id: string; displayName: string };

/** "by [delegate] on behalf of [manager]" (09 SCR-05), with "you" for the viewer. */
function byLine(author: Person, onBehalfOf: Person | null, me: string): string {
  return onBehalfOf ? RECORD.byOnBehalf(nameFor(author, me), nameFor(onBehalfOf, me)) : RECORD.by(nameFor(author, me));
}

export function RecordPage(): ReactNode {
  const { recordId } = recordApi.useParams();
  const { version } = recordApi.useLoaderData();
  const { api, session } = recordApi.useRouteContext();
  const { data: record } = useSuspenseQuery(recordQuery(api, recordId));
  const [shared, setShared] = useState(false);
  const me = session.person.id;
  if (record.view === 'full' && record.state === 'draft') return <Editor key={record.id} record={record} onShared={() => setShared(true)} />;
  return <RecordView record={record} version={version} me={me} arrivedBySubmit={shared} />;
}

interface RecordViewProps {
  record: RecordViewData;
  /** `?v=`: an earlier version, or null for the current one. */
  version: RecordVersion | null;
  me: string;
  /** The editor's submit became this page in place: focus and the announcement follow it, as on a route change. */
  arrivedBySubmit: boolean;
}

function RecordView({ record, version, me, arrivedBySubmit }: RecordViewProps): ReactNode {
  useEffect(() => {
    if (!arrivedBySubmit) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus();
    announce(heading.textContent ?? '');
  }, [arrivedBySubmit]);

  const subjectViewing = record.subject.id === me;
  const chip = record.state === 'submitted' ? <SubmittedChip /> : null;
  if (record.view === 'metadata') {
    return (
      <div className={styles.page}>
        <PageHeader
          title={RECORD.titleFor(record.subject.displayName, formatDate(record.recordOn))}
          documentTitle={CHECKIN}
          back={RECORD.backOther}
          status={chip}
          meta={byLine(record.author, record.onBehalfOf, me)}
        />
        <p>{RECORD.metadataOnly}</p>
      </div>
    );
  }

  const shown = version ?? (record.current ? { ...record.current, recordOn: record.recordOn } : null);
  if (!shown) return <NotFoundPage />; // a draft that isn't the viewer's; the loader has refused it already
  const model = editorModel(record.form);
  const date = formatDate(shown.recordOn);
  const amender = record.author.id === me || record.onBehalfOf?.id === me;
  const answer = (questionId: string) => shown.answers.find((a) => a.questionId === questionId);
  const concern = model.concern ? answer(model.concern.id) : undefined;
  return (
    <div className={styles.page}>
      <PageHeader
        title={subjectViewing ? RECORD.title(date) : RECORD.titleFor(record.subject.displayName, date)}
        documentTitle={CHECKIN}
        back={subjectViewing ? RECORD.backSubject : RECORD.backOther}
        status={chip}
        meta={`${byLine(record.author, record.onBehalfOf, me)} · ${RECORD.version(shown.seq)}`}
      />
      {record.state === 'submitted' && record.firstSubmittedAt ? (
        <InlineMessage
          variant="locked"
          {...(amender
            ? {
                actions: (
                  <Link variant="standalone" href={`/check-ins/${record.id}/amend`}>
                    {RECORD.amend}
                  </Link>
                ),
              }
            : {})}
        >
          {RECORD.locked(formatDateTime(record.firstSubmittedAt))}
          {amender ? ` ${RECORD.lockedAmend}` : null}
        </InlineMessage>
      ) : null}
      {version ? (
        <InlineMessage
          variant="info"
          actions={
            <Link variant="standalone" href={`/check-ins/${record.id}`}>
              {RECORD.readCurrent}
            </Link>
          }
        >
          {RECORD.earlier(version.seq, record.currentSeq)}
        </InlineMessage>
      ) : null}
      <VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />
      <div className={styles.content}>
        {model.content.map((question) => {
          const given = answer(question.id);
          const pointers = given?.type === 'pointers' ? given.value : [];
          const text = given?.type === 'text' ? given.value : '';
          return (
            <section key={question.id} className={styles.answer}>
              <h2 className={styles.sectionTitle}>{question.label}</h2>
              {question.type === 'pointers' && pointers.length > 0 ? (
                <ul>
                  {pointers.map((pointer, index) => (
                    // a version's pointers never change
                    <li key={index} className={styles.plain}>
                      {pointer}
                    </li>
                  ))}
                </ul>
              ) : question.type === 'text' ? (
                <PlainText text={text} empty={RECORD.notAnswered} />
              ) : (
                <p className={styles.muted}>{RECORD.notAnswered}</p>
              )}
            </section>
          );
        })}
        {model.actionItems ? (
          <section className={styles.answer}>
            <h2 className={styles.sectionTitle}>{RECORD.actions}</h2>
            <ItemList items={shown.actionItems} owner={(item) => nameFor(ownerOf(item.owner, record), me)} />
          </section>
        ) : null}
        {concern?.type === 'concern_flag' ? (
          <div className={styles.answer}>
            <p>{RECORD.concern(concern.value)}</p>
            {concern.value && concern.note ? <PlainText text={concern.note} /> : null}
          </div>
        ) : null}
      </div>
      {version ? null : <Acknowledgement record={record} me={me} />}
      <Versions record={record} shownSeq={shown.seq} me={me} />
    </div>
  );
}

/**
 * CMP-49 AcknowledgePanel: the subject acknowledges ("seen, not agreed", BR-34), with an optional note (D83); everyone
 * else sees its status. On success the panel keeps its box (LS-6), focus moves to the confirmation and it's announced.
 */
function Acknowledgement({ record, me }: { record: RecordFull; me: string }): ReactNode {
  const { api } = recordApi.useRouteContext();
  const queryClient = useQueryClient();
  const headingId = useId();
  const panel = useRef<HTMLElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const [today] = useState(istToday);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [box, setBox] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const { ack } = record;
  const acknowledgedOn = ack.acknowledgedAt ? formatDate(istDateOf(ack.acknowledgedAt)) : null;

  useEffect(() => {
    if (!done || !acknowledgedOn) return;
    confirmation.current?.focus();
    announce(confirmation.current?.textContent ?? '');
  }, [done, acknowledgedOn]);

  if (ack.state === 'none') return null;
  if (record.subject.id !== me) {
    // 12 CMP-49 `others`: the status and date, and the subject's note
    return (
      <section className={styles.answer} aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.sectionTitle}>
          {ACKNOWLEDGE.heading}
        </h2>
        <p>{acknowledgedOn ? ACKNOWLEDGE.doneOther(acknowledgedOn) : ACKNOWLEDGE.awaitingOther(record.subject.displayName)}</p>
        {record.ackNote ? (
          <>
            <h3 className={styles.sectionTitle}>{ACKNOWLEDGE.noteHeading(record.subject.displayName)}</h3>
            <PlainText text={record.ackNote} />
          </>
        ) : null}
      </section>
    );
  }

  const acknowledge = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const text = note.trim();
    if ([...text].length > ACK_NOTE_MAX) {
      flushSync(() => setNoteError(MESSAGES.noteLong(ACK_NOTE_MAX)));
      focusField(FIELD_IDS.ackNote);
      return;
    }
    setNoteError(null);
    setPending(true);
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-019'], {
        params: { id: record.id },
        body: text === '' ? {} : { note: text },
        idempotencyKey: newIdempotencyKey(),
      });
      setBox(panel.current?.offsetHeight ?? null);
      setDone(true);
      queryClient.setQueryData(CHECKIN_KEYS.record(record.id), data);
    } catch (error) {
      setPending(false);
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
    }
  };

  const due = ack.dueOn
    ? ack.dueOn < today
      ? ACKNOWLEDGE.overdue(formatDate(ack.dueOn))
      : ACKNOWLEDGE.due(formatDate(ack.dueOn), daysBetween(today, ack.dueOn))
    : null;
  return (
    <section ref={panel} className={styles.panel} aria-labelledby={headingId} style={box === null ? undefined : { minBlockSize: `${box}px` }}>
      <h2 id={headingId} className={styles.sectionTitle}>
        {ACKNOWLEDGE.heading}
      </h2>
      {ack.state === 'acknowledged' && acknowledgedOn ? (
        <>
          <p ref={confirmation} tabIndex={-1} className={styles.confirmation}>
            {ACKNOWLEDGE.done(acknowledgedOn, record.ackNote !== null)}
          </p>
          {record.ackNote ? (
            <>
              <h3 className={styles.sectionTitle}>{ACKNOWLEDGE.yourNote}</h3>
              <PlainText text={record.ackNote} />
            </>
          ) : null}
        </>
      ) : (
        <form className={styles.form} noValidate onSubmit={(event) => void acknowledge(event)}>
          <p>{ACKNOWLEDGE.help}</p>
          <div className={styles.row}>
            <Button variant="quiet" aria-expanded={noteOpen} onPress={() => setNoteOpen((open) => !open)}>
              {ACKNOWLEDGE.addNote}
            </Button>
          </div>
          {noteOpen ? (
            <TextArea
              id={FIELD_IDS.ackNote}
              label={ACKNOWLEDGE.noteLabel}
              description={EDITOR.count([...note].length, ACK_NOTE_MAX)}
              value={note}
              onChange={setNote}
              {...(noteError ? { errorMessage: noteError } : {})}
            />
          ) : null}
          <div className={styles.row}>
            <Button type="submit" variant="primary" isPending={pending} pendingLabel={ACKNOWLEDGE.pending}>
              {ACKNOWLEDGE.button}
            </Button>
            {due ? <span className={styles.muted}>{due}</span> : null}
          </div>
        </form>
      )}
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </section>
  );
}

/** CMP-50 VersionList: newest first, each with its event, time, actor and reason, and a link to read it (UX-05). */
function Versions({ record, shownSeq, me }: { record: RecordFull; shownSeq: number; me: string }): ReactNode {
  const headingId = useId();
  return (
    <section className={styles.answer} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.sectionTitle}>
        {VERSIONS.heading}
      </h2>
      {/* an explicit role: Safari drops a list's semantics when its markers are hidden */}
      <ol className={styles.versions} role="list">
        {[...record.versions].reverse().map((entry) => (
          <li key={entry.seq}>
            <span>
              {VERSIONS.entry(entry.seq, entry.amendReasonCode !== null, formatDateTime(entry.submittedAt), byLine(entry.submittedBy, entry.onBehalfOf, me))}
              {entry.seq === record.currentSeq ? ` ${VERSIONS.current}` : null}
            </span>
            {entry.amendReasonCode ? <span className={styles.muted}>{VERSIONS.reason(AMEND_REASON_WORDS[entry.amendReasonCode])}</span> : null}
            {entry.seq === shownSeq ? null : (
              <Link variant="standalone" href={entry.seq === record.currentSeq ? `/check-ins/${record.id}` : `/check-ins/${record.id}?v=${entry.seq}`}>
                {VERSIONS.read(entry.seq)}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
