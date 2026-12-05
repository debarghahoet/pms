import {
  type FormEvent, type KeyboardEvent, type ReactElement, type ReactNode, type Ref, useEffect, useImperativeHandle,
  useLayoutEffect, useRef, useState,
} from 'react';
import { ActionBar } from '../ActionBar/ActionBar.tsx';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { ErrorSummary, type FormError } from '../ErrorSummary/ErrorSummary.tsx';
import styles from './FormShell.module.css';

/** UX-11: a changed draft saves at most once every 10 seconds. */
export const SAVE_EVERY_MS = 10_000;

/** UX-11's three status strings. The time comes written out by the caller's shared formatter ("10:42 IST", 09 §9.4). */
export const SAVE_STATUS = {
  saving: 'Saving…',
  saved: (time: string): string => `Saved ${time}`,
  failed: 'Not saved: retrying',
} as const;

/** What a page can ask of its form, through `ref`. */
export interface FormShellHandle {
  /** Saves a changed draft now (UX-11: the session warning saves at once). Resolves once it has settled. */
  save(): Promise<void>;
  /** Stops saving and forgets unsaved changes, so leaving writes nothing: after "Discard draft" is confirmed. */
  discard(): void;
  /** Every field's text, labelled by field, as plain text ("Copy text", UX-33). */
  text(): string;
  /** Writes `text()` to the clipboard; call it from the person's press (the paused notice, SessionDialog `ended`). */
  copyText(): Promise<void>;
}

type Variant<T> =
  /** One audited write per action, no draft (SCR-11, SCR-13's hot-fix reason, SCR-25's 1:1 record). */
  | { variant: 'submit-only'; draft?: undefined; onSave?: undefined }
  | {
      /** Autosave (UX-11): only when something changed, at most once every 10 s; leaving or submitting saves at once. */
      variant: 'draft';
      /**
       * The draft's content, compared by its JSON, so a new object with the same content is no change. The draft the
       * form mounts with is taken as saved: render FormShell once the draft has loaded, and remount it (a new `key`)
       * to load another version, such as a conflict's "Load that version".
       */
      draft: T;
      /** Writes the draft (API-015 with If-Match). Resolves with the saved time, written out; rejects to retry in 10 s. */
      onSave: (draft: T) => Promise<string>;
    };

export type FormShellProps<T> = Variant<T> & {
  /** The fields, one child per group: 24 apart. */
  children: ReactNode;
  /** The "Visible to" line (CMP-36), above the first field (UX-01). */
  visibleTo?: ReactNode;
  /** The client's errors from the last submit, in field order: your state, which `validate` sets. */
  errors: readonly FormError[];
  /**
   * Client validation, synchronous (08 §2.3's shared schema): set your errors and return them. With errors, FormShell
   * shows the summary and focuses it in the press's own task (11 §11.10); with none, it goes on to `onSubmit`.
   */
  validate: () => readonly FormError[];
  /**
   * The submit write (API-017). It is called after the forced save, so read the If-Match version when it is called
   * (a ref or the query cache, not a render's state): that save may have just changed it. `submitter` is the pressed
   * submit Button's `value`, if it has one. Reject when it didn't go through (you show why: a dialog or the notice
   * bar, 11 §11.10); autosave resumes.
   */
  onSubmit: (submitter: string | undefined) => Promise<unknown>;
  /** The primary action, 09 §9.2's verb ("Submit"), and its busy label ("Submitting…"). */
  submitLabel: string;
  pendingLabel: string;
  /** Secondary actions after the primary, such as `<Button type="submit" value="next">`. */
  secondary?: ReactNode;
  /** The quiet destructive action at the far end ("Discard draft"). */
  end?: ReactNode;
  /** "Ctrl+Enter submits" (W-03). */
  hint?: string;
  /**
   * The id of the words saying why the form can't be sent now: paused, read-only mode, or a conflict being decided.
   * Submit stays focusable but disabled with that reason (12 §3.0.2), and nothing saves until it clears.
   */
  blockedReasonId?: string;
  className?: string;
  ref?: Ref<FormShellHandle>;
};

const FIELDS = ['text-field', 'text-area', 'date-input', 'radio-group', 'select'].map((c) => `[data-component="${c}"]`).join(', ');
const BUTTON_TYPES = new Set(['submit', 'button', 'reset', 'image']);

/** The text of the elements an `aria-labelledby` names, leaving out any inside `except`. */
function labelledBy(el: Element | null | undefined, except?: Element): string {
  const ids = el?.getAttribute('aria-labelledby')?.split(' ').filter(Boolean) ?? [];
  return ids
    .map((id) => el?.ownerDocument.getElementById(id))
    .filter((node): node is HTMLElement => node !== null && node !== undefined && !except?.contains(node))
    .map((node) => node.textContent?.trim() ?? '')
    .join(' ');
}

/** A kit field's label and value, read from the page: what the person sees. */
function readField(root: HTMLElement): [label: string, value: string] | null {
  const kind = root.dataset['component'];
  if (kind === 'radio-group') {
    const group = root.querySelector('[role="radiogroup"]');
    const chosen = group?.querySelector<HTMLInputElement>('input:checked');
    const words = chosen ? labelledBy(chosen) || (chosen.labels?.[0]?.textContent?.trim() ?? '') : '';
    return [labelledBy(group), words];
  }
  if (kind === 'select') {
    const trigger = root.querySelector('button');
    if (!trigger) return null;
    const value = trigger.querySelector('[data-placeholder]') ? '' : (trigger.textContent?.trim() ?? '');
    return [labelledBy(trigger, trigger), value];
  }
  const control = root.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  return control ? [control.labels?.[0]?.textContent?.trim() ?? '', control.value] : null;
}

/**
 * "Copy text" (UX-33): each field's label, then its value, in the form's order, a blank line between fields
 * *(the format is 12's proposal)*. A RadioGroup gives its chosen option's words; an empty field gives an empty line.
 */
export function formText(form: HTMLFormElement): string {
  return [...form.querySelectorAll<HTMLElement>(FIELDS)]
    .map(readField)
    .filter((entry): entry is [string, string] => entry !== null && entry[0] !== '')
    .map(([label, value]) => `${label}\n${value}`)
    .join('\n\n');
}

interface Live<T> {
  draft: T;
  onSave: ((draft: T) => Promise<string>) | undefined;
  /** `blockedReasonId` is set: paused, read-only mode or a conflict being decided. */
  blocked: boolean;
}

/** The autosave engine: plain state in a closure, because timers and saves outlive renders. */
function createAutosave<T>(first: T, live: { current: Live<T> }, setStatus: (status: string) => void) {
  let saved = JSON.stringify(first);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flight: Promise<void> | null = null;
  let stopped = false; // sent or discarded: nothing more to write
  let sending = false; // a submit is under way: it writes any change itself, just before it sends
  let attached = true; // false once the form has left the page: no timed tries after its last save

  const dirty = (): boolean => !stopped && live.current.onSave !== undefined && JSON.stringify(live.current.draft) !== saved;
  const cancel = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };
  /** Trailing: 10 s after the first change since the last save began, so never two timed saves within 10 s. */
  const schedule = (): void => {
    if (timer !== undefined || !attached || sending || live.current.blocked || !dirty()) return;
    timer = setTimeout(() => {
      timer = undefined;
      void save();
    }, SAVE_EVERY_MS);
  };
  /** Starts the write in the same task, so anything after it (a submit) finds it in flight. */
  function write(): Promise<void> {
    cancel();
    if (flight) return flight.then(write); // one at a time: each If-Match needs the version the last save returned
    const { draft, onSave, blocked } = live.current;
    if (blocked || !onSave || !dirty()) return Promise.resolve();
    const json = JSON.stringify(draft);
    setStatus(SAVE_STATUS.saving);
    const run = onSave(draft)
      .then(
        (time) => {
          saved = json;
          setStatus(SAVE_STATUS.saved(time));
        },
        () => setStatus(SAVE_STATUS.failed),
      )
      .finally(() => {
        flight = null;
        schedule(); // a failure retries; changes made meanwhile wait their 10 s
      });
    flight = run;
    return run;
  }
  /** Any save but a submit's own: none while a submit is under way, since its If-Match must stay current. */
  const save = (): Promise<void> => (sending ? Promise.resolve() : write());
  /**
   * Submitting forces a save (UX-11, 12 CMP-38): a save in flight settles, then any change since is written, so a
   * refused submit loses nothing. It resolves even when that save fails: the submit carries the content too.
   */
  const flush = async (): Promise<void> => {
    sending = true;
    cancel();
    while (flight) await flight;
    await write();
  };
  /** The submit was refused: saving carries on. */
  const resume = (): void => {
    sending = false;
    schedule();
  };
  const stop = (): void => {
    stopped = true;
    cancel();
  };
  /** Mounted, or mounted again after StrictMode's trial unmount. */
  const attach = (): void => {
    attached = true;
    schedule();
  };
  /** The form has left the page (a route change): one save now, and no timed retries once it is gone. */
  const detach = (): void => {
    attached = false;
    cancel();
    void save();
  };
  return { schedule, save, flush, resume, cancel, stop, attach, detach, dirty, busy: (): boolean => flight !== null };
}

/**
 * CMP-38. A form with the kit's submit, autosave and leaving rules: the "Visible to" line, ErrorSummary, the fields,
 * and ActionBar with the save status. Submit and Ctrl+Enter (Cmd+Enter) validate on the client and either focus the
 * summary or send; plain Enter in a one-line field doesn't submit. Leaving the page saves a changed draft at once
 * and asks first while anything is unsaved.
 */
export function FormShell<T>(props: FormShellProps<T>): ReactElement {
  const {
    variant, draft, onSave, children, visibleTo, errors, validate, onSubmit, submitLabel, pendingLabel, secondary, end,
    hint, blockedReasonId, className, ref,
  } = props;
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const focusSummary = useRef(false);
  const touched = useRef(false);

  const blocked = blockedReasonId !== undefined;
  // submit-only has no draft and no onSave, so nothing is ever dirty
  const live = useRef<Live<T>>({ draft: draft as T, onSave, blocked });
  useLayoutEffect(() => {
    live.current = { draft: draft as T, onSave, blocked };
  });
  const [autosave] = useState(() => createAutosave(draft as T, live, setStatus));

  useEffect(() => autosave.schedule(), [autosave, draft]);
  useEffect(() => {
    if (blocked) autosave.cancel();
    else autosave.schedule();
  }, [autosave, blocked]);

  // Leaving saves at once (UX-11), and the browser asks first while anything is unsaved (the leave-page guard).
  useEffect(() => {
    autosave.attach();
    const unsaved = (): boolean => autosave.dirty() || autosave.busy() || (variant === 'submit-only' && touched.current);
    const hide = (): void => {
      if (document.visibilityState === 'hidden') void autosave.save();
    };
    const leave = (): void => void autosave.save();
    const guard = (event: BeforeUnloadEvent): void => {
      if (!unsaved()) return;
      void autosave.save();
      event.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', guard);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', guard);
      autosave.detach(); // a route change leaves the page too
    };
  }, [autosave, variant]);

  // After a failed submit the summary takes focus, in the commit of the press's own task (11 §11.10, SP-7).
  useLayoutEffect(() => {
    if (!focusSummary.current) return;
    focusSummary.current = false;
    summary.current?.focus();
  }, [attempt]);

  useImperativeHandle(ref, () => ({
    save: () => autosave.save(),
    discard: () => {
      autosave.stop();
      touched.current = false;
    },
    text: () => (form.current ? formText(form.current) : ''),
    copyText: () => navigator.clipboard.writeText(form.current ? formText(form.current) : ''),
  }), [autosave]);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitting || blockedReasonId !== undefined) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const value = submitter instanceof HTMLButtonElement && submitter.value !== '' ? submitter.value : undefined;
    focusSummary.current = true;
    setAttempt((n) => n + 1);
    if (validate().length > 0) return;
    focusSummary.current = false;
    setSubmitting(true);
    void (async () => {
      try {
        await autosave.flush(); // submitting saves any change first (UX-11)
        await onSubmit(value);
        autosave.stop(); // sent: leaving now writes nothing
        touched.current = false;
      } catch {
        autosave.resume(); // the caller shows why (a dialog or the notice bar); the draft keeps saving
      } finally {
        setSubmitting(false);
      }
    })();
  };

  const keyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    if (event.key !== 'Enter' || event.isDefaultPrevented() || event.nativeEvent.isComposing) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault(); // the one shortcut (11 §15.5): from any field
      event.currentTarget.requestSubmit();
    } else if (event.target instanceof HTMLInputElement && !BUTTON_TYPES.has(event.target.type)) {
      event.preventDefault(); // no implicit submission from a one-line field *(proposal, 12)*
    }
  };

  return (
    <form
      ref={form}
      noValidate
      className={cx(styles.root, className)}
      data-component="form-shell"
      data-variant={variant}
      onSubmit={submit}
      onKeyDown={keyDown}
      onInput={() => {
        touched.current = true;
      }}
    >
      {visibleTo}
      <ErrorSummary ref={summary} errors={errors} />
      {children}
      <ActionBar
        {...(variant === 'draft' ? { status } : {})}
        {...(hint ? { hint } : {})}
        {...(end ? { end } : {})}
      >
        <Button
          type="submit"
          variant="primary"
          isPending={submitting}
          pendingLabel={pendingLabel}
          {...(blockedReasonId ? { disabledReasonId: blockedReasonId } : {})}
        >
          {submitLabel}
        </Button>
        {secondary}
      </ActionBar>
    </form>
  );
}
