// SCR-04, the check-in editor (09 SCR-04, W-03; 11 §11.9, §11.10), in FormShell (CMP-38): the author's draft, saved
// as they type (UX-11) with If-Match from each answer, checked in the submit's frame (D97), and shared on submit,
// when the page becomes the record in place (SCR-05).
import { ApiErrorCode, RECORD_ENDPOINTS, type RecordFull } from '@pms/contracts/api';
import { Button, Dialog, FormShell, type FormShellHandle, PageHeader } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useCallback, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, newIdempotencyKey } from '../../apiClient.ts';
import { formatTime, isBusinessDate, istToday } from '../../format.ts';
import styles from './checkins.module.css';
import { CHECKIN, DIALOGS, EDITOR } from './copy.ts';
import { CheckinFields } from './fields.tsx';
import { type CheckinValues, type FieldError, contentBody, draftValues, editorModel, validate, visibleToParts } from './model.ts';
import { type Refusal, RefusalDialog, VisibleToLine, refusalOf } from './parts.tsx';
import { CHECKIN_KEYS } from './queries.ts';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

type DraftInput = ReturnType<typeof contentBody>;
type ServerDraft = RecordFull & { draft: NonNullable<RecordFull['draft']> };

/** 409 CONFLICT_STALE: another tab wrote the draft since this one read it (08 §7.1). */
const isStale = (error: unknown): boolean => error instanceof ApiError && error.code === ApiErrorCode.enum.CONFLICT_STALE;

/** The draft as the API takes it: a date it can file the draft under, today or earlier (the window is the API's). */
const savable = (values: CheckinValues, today: string): boolean => isBusinessDate(values.recordOn) && values.recordOn <= today;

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
  const latest = useRef(values); // the values as the person last left them, for the handlers
  const [draft, setDraft] = useState<DraftInput>(() => contentBody(model, values)); // the last one the API can take
  const version = useRef(record.version); // If-Match: the version the last answer gave (08 §7.1)
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [conflict, setConflict] = useState<ServerDraft | null>(null);
  const [discarding, setDiscarding] = useState<'asking' | 'sending' | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [shellKey, setShellKey] = useState(0); // "Load that version" mounts the form again with the other draft
  const shell = useRef<FormShellHandle>(null);
  const blockedId = useId();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  // why nothing is sent: a conflict being decided, a discard on its way, or read-only mode (FormShell `blocked`)
  const blocked = conflict ? DIALOGS.conflict.title : discarding === 'sending' ? DIALOGS.discard.pending : readOnly ? EDITOR.readOnly : null;

  /**
   * A stale version: another tab saved the draft. The 409 names only the version, so the page reads the record again
   * and asks which to keep (09 §9.5); nothing is sent meanwhile.
   */
  const onStale = useCallback(async () => {
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-014'], { params: { id: record.id } });
      if (data.view === 'full' && data.state === 'draft' && data.draft !== null) setConflict({ ...data, draft: data.draft });
      else setRefusal('refused'); // submitted or discarded elsewhere
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal('refused');
      // no answer: FormShell retries the save, which meets the conflict again once the PMS answers
    }
  }, [api, record.id]);

  const change = (patch: Partial<CheckinValues>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setValues(next);
    if (savable(next, today)) setDraft(contentBody(model, next));
  };

  const onSave = async (body: DraftInput): Promise<string> => {
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-015'], { params: { id: record.id }, body, ifMatch: version.current });
      version.current = data.version;
      return formatTime(data.savedAt);
    } catch (error) {
      if (isStale(error)) void onStale();
      throw error;
    }
  };

  const check = () => {
    const found = validate(model, latest.current, today);
    setErrors(found);
    return found;
  };

  const onSubmit = async () => {
    try {
      const { data } = await api.request(RECORD_ENDPOINTS['API-017'], {
        params: { id: record.id },
        body: contentBody(model, latest.current),
        ifMatch: version.current, // read now: the save FormShell forced first may have moved it
        idempotencyKey: newIdempotencyKey(),
      });
      queryClient.setQueryData(CHECKIN_KEYS.record(record.id), data);
      onShared();
    } catch (error) {
      if (isStale(error)) void onStale();
      else if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
      // anything else is the notice bar's or the session flow's to say (D97)
      throw error;
    }
  };

  const discard = async () => {
    setDiscarding('sending'); // blocks saving while the draft goes
    try {
      await api.request(RECORD_ENDPOINTS['API-016'], { params: { id: record.id }, idempotencyKey: newIdempotencyKey() });
      shell.current?.discard();
      await navigate({ to: '/tasks', replace: true });
      queryClient.removeQueries({ queryKey: CHECKIN_KEYS.record(record.id), exact: true });
    } catch (error) {
      setDiscarding(null);
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
    }
  };

  /** "Keep this one": this page's draft is written over the other tab's, at once. */
  const keep = (server: ServerDraft) => {
    version.current = server.version;
    flushSync(() => setConflict(null)); // unblocked before the save, which reads it
    void shell.current?.save();
  };

  /** "Load that version": the other tab's draft replaces this page's, and saving goes on from it. */
  const load = (server: ServerDraft) => {
    const next = draftValues(model, server, today);
    version.current = server.version;
    latest.current = next;
    setValues(next);
    setDraft(contentBody(model, next));
    setErrors([]);
    setConflict(null);
    setShellKey((key) => key + 1);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={EDITOR.title(record.subject.displayName, record.programme.title)}
        documentTitle={CHECKIN}
        back={EDITOR.back}
        {...(record.onBehalfOf ? { meta: EDITOR.onBehalfOf(record.author.displayName, record.onBehalfOf.displayName) } : {})}
      />
      <FormShell
        key={shellKey}
        ref={shell}
        variant="draft"
        draft={draft}
        onSave={onSave}
        visibleTo={<VisibleToLine parts={visibleToParts(record.visibleTo, me, record.subject)} />}
        errors={errors}
        validate={check}
        onSubmit={onSubmit}
        submitLabel={EDITOR.submit(record.subject.displayName)}
        pendingLabel={EDITOR.submitting}
        hint={EDITOR.submitHint}
        end={
          <Button variant="quiet" onPress={() => setDiscarding('asking')} {...(blocked ? { disabledReasonId: blockedId } : {})}>
            {EDITOR.discard}
          </Button>
        }
        {...(blocked ? { blockedReasonId: blockedId } : {})}
      >
        <CheckinFields model={model} values={values} onChange={change} errors={errors} record={record} today={today} me={me} />
      </FormShell>
      {/* the reason a blocked Submit names; the notice bar or the open dialog says it on screen */}
      <span id={blockedId} className={styles.visuallyHidden}>
        {blocked}
      </span>
      <Dialog
        variant="confirm"
        title={DIALOGS.discard.title}
        description={DIALOGS.discard.body}
        isOpen={discarding !== null}
        onOpenChange={(open) => {
          if (!open && discarding === 'asking') setDiscarding(null);
        }}
        isKeyboardDismissDisabled={discarding === 'sending'}
        actions={
          <>
            <Button slot="close" autoFocus>
              {DIALOGS.discard.keep}
            </Button>
            <Button variant="danger" isPending={discarding === 'sending'} pendingLabel={DIALOGS.discard.pending} onPress={() => void discard()}>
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
        isKeyboardDismissDisabled // a choice is needed: nothing saves until one is made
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
