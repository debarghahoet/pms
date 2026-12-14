import {
  type FormEvent, type KeyboardEvent, type ReactElement, type ReactNode, type Ref, useCallback, useEffect, useImperativeHandle,
  useLayoutEffect, useRef, useState,
} from 'react';
import { ActionBar } from '../ActionBar/ActionBar.tsx';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { DrawerBody, DrawerFooter } from '../Drawer/Drawer.tsx';
import { StepButtons, StepsRegistry, type StepsSpec } from '../FormSteps/StepButtons.tsx';
import { ErrorSummary, type FormError } from '../ErrorSummary/ErrorSummary.tsx';
import { type Live, createAutosave } from './autosave.ts';
import styles from './FormShell.module.css';
import { formText } from './formText.ts';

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
   * For a form shown in parts: leaves the primary action out of the footer until the last part, if no `FormSteps` has said which part it is on
   * yet. A `FormSteps` inside does say, and then the footer draws Previous, Next and the primary action in fixed slots (`StepButtons`): the
   * action is in its slot, unseen, until the last part, so nothing in the footer moves between parts. The footer keeps its save status and
   * hint. Ctrl+Enter still submits, so `validate` and `onSubmit` must treat a part that is not the last as "go on", not as a send.
   */
  hideSubmit?: boolean;
  /**
   * The id of the words saying why the form can't be sent now: paused, read-only mode, or a conflict being decided.
   * Submit stays focusable but disabled with that reason (12 §3.0.2), and nothing saves until it clears.
   */
  blockedReasonId?: string;
  /**
   * `page` (default): the form in a page, its actions fixed to the window's bottom. `drawer`: the form fills a `Drawer` that has `fill`: the
   * fields scroll in the drawer's ScrollArea and the actions, with the save status, sit in its footer, in view and in the first paint. The bar
   * adds no height to `--dock-offset`, so nothing behind the drawer moves.
   */
  layout?: 'page' | 'drawer';
  /** Names the drawer's scrolling body (the drawer's title), for `layout="drawer"`. */
  label?: string;
  className?: string;
  ref?: Ref<FormShellHandle>;
};

const BUTTON_TYPES = new Set(['submit', 'button', 'reset', 'image']);

/**
 * CMP-38. A form with the kit's submit, autosave and leaving rules: the "Visible to" line, ErrorSummary, the fields,
 * and ActionBar with the save status. Submit and Ctrl+Enter (Cmd+Enter) validate on the client and either focus the
 * summary or send; plain Enter in a one-line field doesn't submit. Leaving the page saves a changed draft at once
 * and asks first while anything is unsaved.
 */
export function FormShell<T>(props: FormShellProps<T>): ReactElement {
  const {
    variant, draft, onSave, children, visibleTo, errors, validate, onSubmit, submitLabel, pendingLabel, secondary, end,
    hint, hideSubmit = false, blockedReasonId, layout = 'page', label = '', className, ref,
  } = props;
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const focusSummary = useRef(false);
  const touched = useRef(false);

  // a FormSteps inside says which part it is on; this form's footer then draws Previous, Next and the submit in slots that keep their place
  const [steps, setSteps] = useState<StepsSpec | null>(null);
  const register = useCallback((spec: StepsSpec | null): void => {
    setSteps((was) => (was === spec || (was !== null && spec !== null && was.index === spec.index && was.total === spec.total && was.onChange === spec.onChange && was.labels.previous === spec.labels.previous && was.labels.next === spec.labels.next && was.labels.first === spec.labels.first) ? was : spec));
  }, []);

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

  const inDrawer = layout === 'drawer';
  const submitButton = (
    <Button
      type="submit"
      variant="primary"
      isPending={submitting}
      pendingLabel={pendingLabel}
      {...(blockedReasonId ? { disabledReasonId: blockedReasonId } : {})}
    >
      {submitLabel}
    </Button>
  );
  const bar = (
    <ActionBar
      position={inDrawer ? 'drawer' : 'fixed-bottom'}
      {...(variant === 'draft' ? { status } : {})}
      {...(hint ? { hint } : {})}
      {...(end ? { end } : {})}
    >
      {steps !== null ? (
        <StepButtons {...steps}>{submitButton}</StepButtons>
      ) : hideSubmit ? null : (
        submitButton
      )}
      {secondary}
    </ActionBar>
  );
  const fields = (
    <>
      {visibleTo}
      <ErrorSummary ref={summary} errors={errors} />
      {children}
    </>
  );
  return (
    <StepsRegistry value={register}>
      <form
        ref={form}
        noValidate
        className={cx(inDrawer ? styles.drawer : styles.root, className)}
        data-component="form-shell"
        data-variant={variant}
        data-layout={layout}
        onSubmit={submit}
        onKeyDown={keyDown}
        onInput={() => {
          touched.current = true;
        }}
      >
        {inDrawer ? (
          <>
            <DrawerBody label={label}>
              <div className={styles.fields}>{fields}</div>
            </DrawerBody>
            <DrawerFooter>{bar}</DrawerFooter>
          </>
        ) : (
          <>
            {fields}
            {bar}
          </>
        )}
      </form>
    </StepsRegistry>
  );
}
