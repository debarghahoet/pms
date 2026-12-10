// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, type Ref, createElement as h, createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { Drawer } from '../Drawer/Drawer.tsx';
import type { FormError } from '../ErrorSummary/ErrorSummary.tsx';
import { Radio, RadioGroup } from '../RadioGroup/RadioGroup.tsx';
import { Select, SelectItem } from '../Select/Select.tsx';
import { TextArea } from '../TextArea/TextArea.tsx';
import { TextField } from '../TextField/TextField.tsx';
import { SAVE_EVERY_MS } from './autosave.ts';
import { FormShell, type FormShellHandle } from './FormShell.tsx';
import { formText } from './formText.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Draft {
  pointer: string;
  concern: string;
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface PageProps {
  onSave?: (draft: Draft) => Promise<string>;
  onSubmit?: (submitter: string | undefined) => Promise<unknown>;
  blockedReasonId?: string;
  handle?: Ref<FormShellHandle>;
}

/** SCR-04 in miniature: the caller keeps the draft and the errors; FormShell does the rest. */
function Page({ onSave = () => Promise.resolve('10:42 IST'), onSubmit = () => Promise.resolve(), blockedReasonId, handle }: PageProps): ReactElement {
  const [draft, setDraft] = useState<Draft>({ pointer: '', concern: '' });
  const [errors, setErrors] = useState<readonly FormError[]>([]);
  const validate = (): readonly FormError[] => {
    const found = draft.pointer === '' ? [{ fieldId: 'pointer', message: 'Add your first pointer.' }] : [];
    setErrors(found);
    return found;
  };
  const pointerError = errors.find((e) => e.fieldId === 'pointer')?.message;
  return h(FormShell<Draft>, {
    variant: 'draft',
    draft: { ...draft }, // a new object every render: compared by its JSON
    onSave,
    errors,
    validate,
    onSubmit,
    submitLabel: 'Submit',
    pendingLabel: 'Submitting…',
    hint: 'Ctrl+Enter submits',
    secondary: h(Button, { type: 'submit', value: 'next', children: 'Submit and start next' }),
    ...(blockedReasonId ? { blockedReasonId } : {}),
    ...(handle ? { ref: handle } : {}),
    children: [
      h(TextField, {
        key: 'pointer', id: 'pointer', label: 'Pointer 1', value: draft.pointer,
        onChange: (pointer: string) => setDraft((d) => ({ ...d, pointer })),
        ...(pointerError ? { errorMessage: pointerError } : {}),
      }),
      h(TextArea, { key: 'concern', id: 'concern', label: 'Concern', value: draft.concern, onChange: (concern: string) => setDraft((d) => ({ ...d, concern })) }),
      h('p', { key: 'why', id: 'why' }, 'The PMS is paused until 05:30 IST.'),
    ],
  });
}

const type = (name: string, value: string): void => {
  act(() => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } }));
};
const status = (): string | null => screen.getByRole('status').textContent;
/** Lets settled promises run their callbacks inside act: a submit's forced save, then its send, take a few turns. */
const flush = async (): Promise<void> => {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  });
};

describe('FormShell (CMP-38)', () => {
  it('lays out the "Visible to" line, the fields, then ActionBar with Submit as its primary', () => {
    render(h(FormShell, {
      variant: 'submit-only', visibleTo: h('p', null, 'Visible to: you · your manager'), errors: [], validate: () => [],
      onSubmit: () => Promise.resolve(), submitLabel: 'Submit', pendingLabel: 'Submitting…',
      children: h(TextField, { label: 'Reason' }),
    }));
    const form = document.querySelector<HTMLFormElement>('form[data-component="form-shell"]');
    expect(form?.noValidate).toBe(true);
    expect([...(form?.children ?? [])].map((el) => el.getAttribute('data-component') ?? el.textContent)).toEqual([
      'Visible to: you · your manager', 'text-field', 'action-bar',
    ]);
    const submit = within(screen.getByRole('group', { name: 'Form actions' })).getByRole('button', { name: 'Submit' });
    expect([submit.getAttribute('type'), submit.dataset['variant']]).toEqual(['submit', 'primary']);
    expect(screen.queryByRole('status')).toBeNull(); // no draft, no save status
  });

  it('after a failed submit, shows the summary and the field\'s message and focuses the summary, sending nothing', () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    render(h(Page, { onSubmit }));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
    const summary = screen.getByRole('group', { name: 'There\'s a problem' });
    expect(document.activeElement).toBe(summary);
    expect(summary.closest('form')?.firstElementChild).toBe(summary); // at the top, before the fields
    expect(screen.getByRole('textbox', { name: 'Pointer 1' }).getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();

    act(() => screen.getByRole('textbox', { name: 'Pointer 1' }).focus());
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
    expect(document.activeElement).toBe(summary); // every failed press focuses it again
  });

  it('sends once with the pressed button\'s value, the primary busy until it settles', async () => {
    const sent = deferred<void>();
    const onSubmit = vi.fn(() => sent.promise);
    render(h(Page, { onSubmit }));
    type('Pointer 1', 'Shipped the billing retry fix');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit and start next' })));
    await flush();
    expect(onSubmit.mock.calls).toEqual([['next']]);
    const primary = screen.getByRole('button', { name: 'Submitting…' });
    expect(primary.hasAttribute('data-pending')).toBe(true);
    act(() => fireEvent.keyDown(screen.getByRole('textbox', { name: 'Pointer 1' }), { key: 'Enter', ctrlKey: true }));
    expect(onSubmit).toHaveBeenCalledTimes(1); // not again while busy
    sent.resolve();
    await flush();
    expect(screen.getByRole('button', { name: 'Submit' })).toBe(primary);
  });

  it('submits on Ctrl+Enter or Cmd+Enter from any field, once; plain Enter in a one-line field does not', async () => {
    const onSubmit = vi.fn((submitter: string | undefined) => Promise.resolve(submitter));
    render(h(Page, { onSubmit }));
    type('Pointer 1', 'Led the design review');
    act(() => fireEvent.keyDown(screen.getByRole('textbox', { name: 'Pointer 1' }), { key: 'Enter', ctrlKey: true }));
    await flush();
    act(() => fireEvent.keyDown(screen.getByRole('textbox', { name: 'Concern' }), { key: 'Enter', metaKey: true }));
    await flush();
    expect(onSubmit.mock.calls).toEqual([[undefined], [undefined]]); // the TextArea's own Ctrl+Enter is not sent twice

    expect(fireEvent.keyDown(screen.getByRole('textbox', { name: 'Pointer 1' }), { key: 'Enter' })).toBe(false);
    expect(fireEvent.keyDown(screen.getByRole('textbox', { name: 'Concern' }), { key: 'Enter' })).toBe(true); // a new line
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('gives every field\'s text, labelled by field, for "Copy text", and copies it', async () => {
    const handle = createRef<FormShellHandle>();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(h(FormShell, {
      variant: 'submit-only', errors: [], validate: () => [], onSubmit: () => Promise.resolve(), submitLabel: 'Submit',
      pendingLabel: 'Submitting…', ref: handle,
      children: [
        h(TextField, { key: 'p', label: 'Pointer 1', defaultValue: 'Shipped the billing retry fix' }),
        h(TextArea, { key: 'c', label: 'Concern' }),
        h(RadioGroup, { key: 'r', label: 'Concern raised?', defaultValue: 'no', children: [h(Radio, { key: 'no', value: 'no', children: 'No' }), h(Radio, { key: 'yes', value: 'yes', children: 'Yes' })] }),
        h(Select, { key: 's', label: 'Team', defaultValue: 'tech', children: [h(SelectItem, { key: 'tech', id: 'tech', children: 'Tech' })] }),
      ],
    }));
    const text = 'Pointer 1\nShipped the billing retry fix\n\nConcern\n\n\nConcern raised?\nNo\n\nTeam\nTech';
    expect(handle.current?.text()).toBe(text);
    const form = document.querySelector('form');
    expect(form ? formText(form) : null).toBe(text);
    await act(() => handle.current?.copyText());
    expect(writeText).toHaveBeenCalledWith(text);
  });

  describe('autosave (UX-11)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('saves a change 10 s after it, once, and says so in the polite status line', async () => {
      const saved = deferred<string>();
      const onSave = vi.fn(() => saved.promise);
      render(h(Page, { onSave }));
      expect(status()).toBe('');
      type('Pointer 1', 'Shipped');
      type('Pointer 1', 'Shipped the fix');
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS - 1));
      expect(onSave).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      await flush();
      expect(onSave.mock.calls).toEqual([[{ pointer: 'Shipped the fix', concern: '' }]]);
      expect(status()).toBe('Saving…');
      saved.resolve('10:42 IST');
      await flush();
      expect(status()).toBe('Saved 10:42 IST');
      act(() => vi.advanceTimersByTime(3 * SAVE_EVERY_MS));
      expect(onSave).toHaveBeenCalledTimes(1); // nothing changed since
    });

    it('saves nothing when the content is back as it was, or on leaving with no change', async () => {
      const onSave = vi.fn(() => Promise.resolve('10:42 IST'));
      const { unmount } = render(h(Page, { onSave }));
      type('Pointer 1', 'x');
      type('Pointer 1', '');
      act(() => vi.advanceTimersByTime(2 * SAVE_EVERY_MS));
      unmount();
      await flush();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('saves at most 6 times in 60 s of typing', async () => {
      const onSave = vi.fn(() => Promise.resolve('10:42 IST'));
      render(h(Page, { onSave }));
      for (let s = 1; s <= 60; s += 1) {
        type('Concern', `word ${String(s)}`);
        act(() => vi.advanceTimersByTime(1000));
        await flush();
      }
      expect(onSave.mock.calls.length).toBeGreaterThan(0);
      expect(onSave.mock.calls.length).toBeLessThanOrEqual(6);
    });

    it('says "Not saved: retrying" when a save fails, and tries again 10 s later', async () => {
      const onSave = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('10:43 IST');
      render(h(Page, { onSave }));
      type('Pointer 1', 'Shipped the fix');
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS));
      await flush();
      expect(status()).toBe('Not saved: retrying');
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS));
      await flush();
      expect(onSave).toHaveBeenCalledTimes(2);
      expect(status()).toBe('Saved 10:43 IST');
    });

    it('saves at once on save() (the session warning), when the page is hidden, and when it unmounts', async () => {
      const handle = createRef<FormShellHandle>();
      const onSave = vi.fn((d: Draft) => Promise.resolve(d.pointer));
      const { unmount } = render(h(Page, { onSave, handle }));
      type('Pointer 1', 'one');
      await act(() => handle.current?.save());
      type('Pointer 1', 'two');
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      await flush();
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      type('Pointer 1', 'three');
      unmount();
      await flush();
      expect(onSave.mock.calls.map(([d]) => d.pointer)).toEqual(['one', 'two', 'three']);
    });

    it('asks before the page unloads while a change is unsaved, and not once it is saved', async () => {
      render(h(Page, {}));
      const unload = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      expect(unload()).toBe(true);
      type('Pointer 1', 'Shipped the fix');
      expect(unload()).toBe(false); // the guard; it starts the save too
      await flush();
      expect(status()).toBe('Saved 10:42 IST');
      expect(unload()).toBe(true);
    });

    it('on submit, lets a save in flight settle, saves the change since, then sends; a sent form writes nothing more', async () => {
      const log: string[] = [];
      const first = deferred<string>();
      const onSave = vi.fn((d: Draft) => {
        log.push(`save ${d.pointer}`);
        return log.length === 1 ? first.promise : Promise.resolve('10:43 IST');
      });
      const onSubmit = vi.fn(() => {
        log.push('submit');
        return Promise.resolve();
      });
      const { unmount } = render(h(Page, { onSave, onSubmit }));
      type('Pointer 1', 'Shipped');
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS));
      type('Pointer 1', 'Shipped the fix');
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
      await flush();
      expect(log).toEqual(['save Shipped']); // each If-Match needs the version the save before it returns
      first.resolve('10:42 IST');
      await flush();
      expect(log).toEqual(['save Shipped', 'save Shipped the fix', 'submit']); // 12 CMP-38: submitting forces a save
      unmount();
      act(() => vi.advanceTimersByTime(2 * SAVE_EVERY_MS));
      await flush();
      expect(onSave).toHaveBeenCalledTimes(2);
    });

    it('keeps the change saved when a submit is refused, and goes on saving', async () => {
      const onSave = vi.fn((d: Draft) => Promise.resolve(d.pointer));
      const onSubmit = vi.fn(() => Promise.reject(new Error('WINDOW_CLOSED')));
      render(h(Page, { onSave, onSubmit }));
      type('Pointer 1', 'Shipped the fix');
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
      await flush();
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(status()).toBe('Saved Shipped the fix');
      expect(screen.getByRole('button', { name: 'Submit' }).hasAttribute('data-pending')).toBe(false);
      type('Pointer 1', 'Shipped the retry fix');
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS));
      await flush();
      expect(onSave.mock.calls.map(([d]) => d.pointer)).toEqual(['Shipped the fix', 'Shipped the retry fix']);
    });

    it('sends even when the forced save fails, since the submit carries the content too', async () => {
      const onSave = vi.fn(() => Promise.reject(new Error('offline')));
      const onSubmit = vi.fn(() => Promise.resolve());
      render(h(Page, { onSave, onSubmit }));
      type('Pointer 1', 'Shipped the fix');
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
      await flush();
      expect([onSave.mock.calls.length, onSubmit.mock.calls.length]).toEqual([1, 1]);
      act(() => vi.advanceTimersByTime(2 * SAVE_EVERY_MS));
      await flush();
      expect(onSave).toHaveBeenCalledTimes(1); // sent: nothing retries
    });

    it('tries once when it leaves the page, and not again once it has gone', async () => {
      const onSave = vi.fn(() => Promise.reject(new Error('offline')));
      const { unmount } = render(h(Page, { onSave }));
      type('Pointer 1', 'Shipped the fix');
      unmount();
      await flush();
      act(() => vi.advanceTimersByTime(3 * SAVE_EVERY_MS));
      await flush();
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('saves nothing while blocked, Submit disabled with the reason, and saves once it clears', async () => {
      const onSave = vi.fn(() => Promise.resolve('10:44 IST'));
      const onSubmit = vi.fn(() => Promise.resolve());
      const { rerender } = render(h(Page, { onSave, onSubmit, blockedReasonId: 'why' }));
      type('Pointer 1', 'Shipped the fix');
      act(() => vi.advanceTimersByTime(2 * SAVE_EVERY_MS));
      const submit = screen.getByRole('button', { name: 'Submit' });
      expect(submit.getAttribute('aria-disabled')).toBe('true');
      expect(submit.getAttribute('aria-describedby')).toContain('why');
      act(() => fireEvent.keyDown(screen.getByRole('textbox', { name: 'Pointer 1' }), { key: 'Enter', ctrlKey: true }));
      await flush();
      expect([onSave.mock.calls.length, onSubmit.mock.calls.length]).toEqual([0, 0]);

      rerender(h(Page, { onSave, onSubmit }));
      act(() => vi.advanceTimersByTime(SAVE_EVERY_MS));
      await flush();
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('writes nothing on leaving after discard() (Discard draft)', async () => {
      const handle = createRef<FormShellHandle>();
      const onSave = vi.fn(() => Promise.resolve('10:42 IST'));
      const { unmount } = render(h(Page, { onSave, handle }));
      type('Pointer 1', 'Shipped the fix');
      act(() => handle.current?.discard());
      unmount();
      act(() => vi.advanceTimersByTime(2 * SAVE_EVERY_MS));
      await flush();
      expect(onSave).not.toHaveBeenCalled();
    });
  });
});

describe('FormShell in a drawer (layout="drawer")', () => {
  function inDrawer(onSubmit: (submitter: string | undefined) => Promise<unknown> = () => Promise.resolve()): ReactElement {
    return h(
      'div',
      null,
      h('main', null, 'The page behind'),
      h(
        Drawer,
        { title: 'Write a check-in', size: 'lg', isOpen: true, fill: true },
        h(FormShell<Draft>, {
          variant: 'draft',
          draft: { pointer: '', concern: '' },
          onSave: () => Promise.resolve('10:42 IST'),
          errors: [],
          validate: () => [],
          onSubmit,
          submitLabel: 'Share',
          pendingLabel: 'Sharing…',
          hint: 'Ctrl+Enter shares',
          layout: 'drawer',
          label: 'Write a check-in',
          children: h(TextField, { label: 'Pointer 1' }),
        }),
      ),
    );
  }

  it('holds its fields in the drawer\'s one ScrollArea and its actions in the drawer\'s footer, in the first paint', () => {
    render(inDrawer());
    const drawer = screen.getByRole('dialog', { name: 'Write a check-in' });
    const form = drawer.querySelector('form');
    expect(form?.dataset['layout']).toBe('drawer');
    expect(drawer.querySelectorAll('[data-component="scroll-area"]')).toHaveLength(1);
    expect(within(drawer.querySelector('[data-component="scroll-area"]') as HTMLElement).getByRole('textbox', { name: 'Pointer 1' })).toBeTruthy();
    // the actions are not in the scrolling body: they sit under it, with the save status line reserved
    const bar = within(drawer).getByRole('group', { name: 'Form actions' });
    expect(drawer.querySelector('[data-component="scroll-area"]')?.contains(bar)).toBe(false);
    expect(bar.parentElement?.getAttribute('data-position')).toBe('drawer');
    expect(within(bar).getByRole('status').textContent).toBe('');
    expect(within(bar).getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('paints no fixed bar and adds no height to --dock-offset, so nothing behind the drawer moves', () => {
    render(inDrawer());
    expect(document.querySelector('[data-position="fixed-bottom"]')).toBeNull();
    expect(['', '0px']).toContain(document.documentElement.style.getPropertyValue('--dock-offset'));
  });

  it('submits from the drawer\'s footer button, which is inside the form', async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    render(inDrawer(onSubmit));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Share' })));
    await act(() => Promise.resolve());
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
