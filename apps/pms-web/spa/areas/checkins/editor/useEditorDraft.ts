// The editor's state and what it does (09 SCR-04, W-03; 11 §11.9, §11.10): the values as the person last left them, the
// draft saved from them with If-Match (UX-11), the checks a submit runs, a stale version's two ways out, and the discard.
// Presentation is ../drawer/WriteForm.tsx and ./EditorDialogs.tsx.
import { ApiErrorCode, type RecordFull } from '@pms/contracts/api';
import type { FormShellHandle } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ApiError } from '../../../apiClient.ts';
import { formatTime, isBusinessDate, istToday } from '../../../format.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { type CheckinValues, type FieldError, contentBody, draftValues, editorModel, validate } from '../model.ts';
import { CHECKIN_KEYS, discardDraft, readRecord, saveDraft, showNext, submitDraft } from '../queries.ts';
import { type Refusal, refusalOf } from '../refusal.ts';

type DraftInput = ReturnType<typeof contentBody>;
export type ServerDraft = RecordFull & { draft: NonNullable<RecordFull['draft']> };

/** 409 CONFLICT_STALE: another tab wrote the draft since this one read it (08 §7.1). */
const isStale = (error: unknown): boolean => error instanceof ApiError && error.code === ApiErrorCode.enum.CONFLICT_STALE;

/** The draft as the API takes it: a date it can file the draft under, today or earlier (the window is the API's). */
const savable = (values: CheckinValues, today: string): boolean => isBusinessDate(values.recordOn) && values.recordOn <= today;

/** What the page that holds the editor does when the draft is shared (the record, as the subject will read it) or discarded. */
export interface EditorExits {
  onShared: (shared: RecordFull) => void;
  onDiscarded: () => void;
}

export function useEditorDraft(record: RecordFull, { onShared, onDiscarded }: EditorExits) {
  const { api, session } = useWorkspace();
  const queryClient = useQueryClient();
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

  /**
   * A stale version: another tab saved the draft. The 409 names only the version, so the page reads the record again
   * and asks which to keep (09 §9.5); nothing is sent meanwhile.
   */
  const onStale = useCallback(async () => {
    try {
      const data = await readRecord(api, record.id);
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
      const data = await saveDraft(api, record.id, body, version.current);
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
      // the version is read now: the save FormShell forced first may have moved it
      const data = await submitDraft(api, record.id, contentBody(model, latest.current), version.current);
      showNext(queryClient, data); // the record page this goes to shows it: it reads nothing more
      onShared(data);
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
      await discardDraft(api, record.id);
      shell.current?.discard();
      queryClient.removeQueries({ queryKey: CHECKIN_KEYS.record(record.id), exact: true });
      onDiscarded();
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

  return {
    me: session.person.id,
    today,
    model,
    values,
    draft,
    errors,
    conflict,
    discarding,
    setDiscarding,
    refusal,
    setRefusal,
    shellKey,
    shell,
    change,
    check,
    onSave,
    onSubmit,
    discard,
    keep,
    load,
  };
}
