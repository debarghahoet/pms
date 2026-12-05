// SCR-04, the check-in editor (09 SCR-04, W-03; 11 §11.9, §11.10): the author's draft, saved as they type (UX-11),
// checked in the submit's frame (D97), and shared on submit, when the page becomes the record in place (SCR-05).
// TODO(AG-09 CMP-38): FormShell takes over the autosave, the summary, the action bar and the leave-page guard.
import { ApiErrorCode, RECORD_ENDPOINTS, type RecordFull } from '@pms/contracts/api';
import { Button, Dialog, PageHeader } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type FormEvent, type KeyboardEvent, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { formatTime, isBusinessDate, istToday } from '../../format.ts';
import { type Autosave, type SaveStatus, createAutosave } from './autosave.ts';
import styles from './checkins.module.css';
import { AUTOSAVE, CHECKIN, DIALOGS, EDITOR } from './copy.ts';
import { CheckinFields } from './fields.tsx';
import { type CheckinValues, type FieldError, contentBody, draftValues, editorModel, validate, visibleToParts } from './model.ts';
import { ActionBar, ErrorSummary, type Refusal, RefusalDialog, VisibleToLine, refusalOf } from './parts.tsx';
import { CHECKIN_KEYS } from './queries.ts';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

type DraftInput = ReturnType<typeof contentBody>;

/** UX-11's words for the status line; a conflict is the dialog's to say. */
function statusText(status: SaveStatus): string {
  switch (status.kind) {
    case 'saving':
      return AUTOSAVE.saving;
    case 'saved':
      return AUTOSAVE.saved(formatTime(status.at));
    case 'failed':
      return AUTOSAVE.failed;
    case 'idle':
    case 'conflict':
      return '';
  }
}

/** 409 CONFLICT_STALE: another tab wrote the draft since this one read it (08 §7.1). */
const isStale = (error: unknown): boolean => error instanceof ApiError && error.code === ApiErrorCode.enum.CONFLICT_STALE;

type EditorDialog = { kind: 'conflict'; server: RecordFull & { draft: NonNullable<RecordFull['draft']> } } | { kind: 'discard' } | null;

export interface EditorProps {
  /** The author's draft, in their `full` view. */
  record: RecordFull;
  /** The submit's answer is in the record's query: the page shows it as SCR-05. */
  onShared: () => void;
}

export function Editor({ record, onShared }: EditorProps): ReactNode {
  const { api, system, session } = recordApi.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const me = session.person.id;
  const [today] = useState(istToday);
  const model = useMemo(() => editorModel(record.form), [record.form]);
  const [values, setValues] = useState(() => draftValues(model, record, today));
  const latest = useRef(values); // what the handlers send: the values as the person last left them
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [status, setStatus] = useState<SaveStatus>(() => (record.draft ? { kind: 'saved', at: record.draft.savedAt } : { kind: 'idle' }));
  const [dialog, setDialog] = useState<EditorDialog>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const autosave = useRef<Autosave<DraftInput> | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const readOnlyId = useId();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';

  /**
   * A stale version: another tab saved the draft. The 409 names only the version, so the page reads the record again
   * and asks which to keep (09 §9.5); nothing is sent meanwhile. A read the service didn't answer tries the save again
   * later, which meets the conflict again once it's back.
   */
  const onStale = useCallback(async () => {
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-014'], { params: { id: record.id } });
      if (data.view === 'full' && data.state === 'draft' && data.draft !== null) setDialog({ kind: 'conflict', server: { ...data, draft: data.draft } });
      else setRefusal('refused'); // submitted or discarded elsewhere
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'rejected') return setRefusal('refused');
      const saver = autosave.current;
      saver?.resume(saver.version, contentBody(model, latest.current));
    }
  }, [api, record.id, model]);

  useEffect(() => {
    const saver = createAutosave<DraftInput>({
      version: record.version,
      save: async (body, version) => (await api.request(RECORD_ENDPOINTS['API-015'], { params: { id: record.id }, body, ifMatch: version })).data,
      isConflict: isStale,
      onStatus: setStatus,
      onConflict: () => void onStale(),
    });
    autosave.current = saver;
    return () => {
      autosave.current = null;
      saver.leave(); // UX-11: what's unsaved goes now
    };
  }, [api, record.id, record.version, onStale]);

  const change = (patch: Partial<CheckinValues>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setValues(next);
    // the API refuses a draft dated in the future or left blank: it waits for a date it can take
    if (isBusinessDate(next.recordOn) && next.recordOn <= today) autosave.current?.change(contentBody(model, next));
  };

  const submit = async () => {
    if (submitting) return;
    const found = validate(model, latest.current, today);
    if (found.length > 0) {
      flushSync(() => setErrors(found)); // in the press's frame (LS-9), then focus goes to the summary
      summary.current?.focus();
      return;
    }
    setErrors([]);
    setSubmitting(true);
    const saver = autosave.current;
    const version = saver ? await saver.hold() : record.version;
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-017'], {
        params: { id: record.id },
        body: contentBody(model, latest.current),
        ifMatch: version,
        idempotencyKey: newIdempotencyKey(),
      });
      saver?.stop();
      queryClient.setQueryData(CHECKIN_KEYS.record(record.id), data);
      onShared();
    } catch (error) {
      setSubmitting(false);
      if (isStale(error)) return void onStale(); // held until the person chooses
      saver?.release();
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
      // anything else is the notice bar's or the session flow's to say (D97)
    }
  };

  const discard = async () => {
    setDiscarding(true);
    const saver = autosave.current;
    await saver?.hold();
    try {
      await api.request(RECORD_ENDPOINTS['API-016'], { params: { id: record.id }, idempotencyKey: newIdempotencyKey() });
      saver?.stop();
      await navigate({ to: '/tasks', replace: true });
      queryClient.removeQueries({ queryKey: CHECKIN_KEYS.record(record.id), exact: true });
    } catch (error) {
      setDiscarding(false);
      setDialog(null);
      saver?.release();
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
    }
  };

  /** "Load that version": the other tab's draft replaces this page's, and saving carries on from it. */
  const load = (server: RecordFull & { draft: NonNullable<RecordFull['draft']> }) => {
    const next = draftValues(model, server, today);
    latest.current = next;
    setValues(next);
    setErrors([]);
    setStatus({ kind: 'saved', at: server.draft.savedAt });
    autosave.current?.resume(server.version);
    setDialog(null);
  };

  /** "Keep this one": this page's draft is saved over the other, at once. */
  const keep = (server: RecordFull) => {
    autosave.current?.resume(server.version, contentBody(model, latest.current));
    setDialog(null);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };
  // Ctrl+Enter (Cmd+Enter) submits from any field (09 §10.3); TextArea's own handler has already sent it
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.defaultPrevented) return;
    event.preventDefault();
    event.currentTarget.requestSubmit();
  };

  const held = readOnly ? { disabledReasonId: readOnlyId } : {};
  const conflict = dialog?.kind === 'conflict' ? dialog.server : null;
  return (
    <div className={styles.page}>
      <PageHeader
        title={EDITOR.title(record.subject.displayName, record.programme.title)}
        documentTitle={CHECKIN}
        back={EDITOR.back}
        {...(record.onBehalfOf ? { meta: EDITOR.onBehalfOf(record.author.displayName, record.onBehalfOf.displayName) } : {})}
      />
      <VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />
      <ErrorSummary ref={summary} errors={errors} />
      <form className={styles.form} noValidate onSubmit={onSubmit} onKeyDown={onKeyDown}>
        <CheckinFields model={model} values={values} onChange={change} errors={errors} record={record} today={today} me={me} />
        <ActionBar status={statusText(status)}>
          <Button variant="primary" isPending={submitting} pendingLabel={EDITOR.submitting} onPress={() => void submit()} {...held}>
            {EDITOR.submit(record.subject.displayName)}
          </Button>
          <span className={styles.muted}>{EDITOR.submitHint}</span>
          {readOnly ? (
            <p id={readOnlyId} className={styles.muted}>
              {EDITOR.readOnly}
            </p>
          ) : null}
          <Button variant="quiet" className={styles.end ?? ''} onPress={() => setDialog({ kind: 'discard' })} {...held}>
            {EDITOR.discard}
          </Button>
        </ActionBar>
      </form>
      <Dialog
        variant="confirm"
        title={DIALOGS.discard.title}
        description={DIALOGS.discard.body}
        isOpen={dialog?.kind === 'discard'}
        onOpenChange={(open) => {
          if (!open && !discarding) setDialog(null);
        }}
        isKeyboardDismissDisabled={discarding}
        actions={
          <>
            <Button slot="close" autoFocus>
              {DIALOGS.discard.keep}
            </Button>
            <Button variant="danger" isPending={discarding} pendingLabel={DIALOGS.discard.pending} onPress={() => void discard()}>
              {DIALOGS.discard.discard}
            </Button>
          </>
        }
      />
      <Dialog
        variant="conflict"
        title={DIALOGS.conflict.title}
        description={conflict ? DIALOGS.conflict.body(formatTime(conflict.draft.savedAt)) : ''}
        isOpen={conflict !== null}
        isKeyboardDismissDisabled // a choice is needed: nothing is saved until one is made
        actions={
          conflict ? (
            <>
              <Button autoFocus onPress={() => keep(conflict)}>
                {DIALOGS.conflict.keep}
              </Button>
              <Button variant="primary" onPress={() => load(conflict)}>
                {DIALOGS.conflict.load}
              </Button>
            </>
          ) : null
        }
      />
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </div>
  );
}
