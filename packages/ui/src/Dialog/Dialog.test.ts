// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Fragment, type ReactElement, createElement as h, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { mountAnnouncer, unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { TextField } from '../TextField/TextField.tsx';
import { Dialog, type DialogProps, DialogTrigger } from './Dialog.tsx';

// happy-dom's document isn't an instance of its window's Document, so React Aria's isFocusWithin is
// always false there, and useDialog takes focus back from an autoFocus button. A browser's document
// passes that check; this makes happy-dom's pass it too.
Object.defineProperty(window.Document, Symbol.hasInstance, {
  value: (v: unknown) => typeof v === 'object' && v !== null && (v as { nodeType?: unknown }).nodeType === 9,
});

beforeEach(mountAnnouncer);
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

const describedBy = (el: HTMLElement): string =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`).join(' | ');

const release = (extra: Partial<DialogProps> = {}): ReactElement =>
  h(Dialog, {
    variant: 'confirm',
    title: 'Release 9 ratings?',
    description: 'The 9 people see their ratings at once. You can\'t take a release back.',
    actions: h(Fragment, null,
      h(Button, { slot: 'close', autoFocus: true, children: 'Cancel' }),
      h(Button, { variant: 'primary', children: 'Release 9 ratings' }),
    ),
    ...extra,
  });

// After a virtual click React Aria moves focus a frame later, so the tests wait for it
const focusOn = (el: HTMLElement): Promise<void> => waitFor(() => expect(document.activeElement).toBe(el));
const escape = (): void => {
  act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
};

function openFromTrigger(dialog: ReactElement = release()): HTMLElement {
  render(h('div', null, h('main', null, 'Page'), h(DialogTrigger, null, h(Button, { children: 'Release all approved (9)' }), dialog)));
  const opener = screen.getByRole('button', { name: 'Release all approved (9)' });
  act(() => opener.focus());
  act(() => fireEvent.keyDown(opener, { key: 'Enter' }));
  act(() => fireEvent.keyUp(opener, { key: 'Enter' }));
  return opener;
}

describe('Dialog (CMP-16)', () => {
  it('is closed until its trigger opens it', () => {
    render(h(DialogTrigger, null, h(Button, { children: 'Release all approved (9)' }), release()));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('opens a confirm as an alert dialog, named by its question and described by its consequence', () => {
    openFromTrigger();
    const dialog = screen.getByRole('alertdialog', { name: 'Release 9 ratings?' });
    expect(describedBy(dialog)).toBe('The 9 people see their ratings at once. You can\'t take a release back.');
    expect(dialog.querySelector('h2')?.textContent).toBe('Release 9 ratings?');
    expect([dialog.dataset['component'], dialog.dataset['variant']]).toEqual(['dialog', 'confirm']);
  });

  it('puts focus on the least destructive button, hides the page behind it, and has no close button', async () => {
    openFromTrigger();
    await focusOn(screen.getByRole('button', { name: 'Cancel' }));
    // React Aria marks the page's top-level container inert (or aria-hidden), not each element in it
    expect(document.querySelector('main')?.closest('[inert], [aria-hidden="true"]')).not.toBeNull();
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Release 9 ratings']);
  });

  it('cancels on Escape and on its close slot, and focus returns to the opener', async () => {
    const opener = openFromTrigger();
    await focusOn(screen.getByRole('button', { name: 'Cancel' }));
    escape();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await focusOn(opener);

    act(() => fireEvent.click(opener));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await focusOn(opener);
  });

  it('keeps Escape for the action while it runs, if asked', async () => {
    openFromTrigger(release({ isKeyboardDismissDisabled: true }));
    await focusOn(screen.getByRole('button', { name: 'Cancel' }));
    escape();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('is heard while its action runs: the pending text reaches the live region the dialog leaves visible', () => {
    function Releasing(): ReactElement {
      const [busy, setBusy] = useState(false);
      return release({
        isOpen: true,
        actions: h(Button, { variant: 'primary', isPending: busy, pendingLabel: 'Releasing…', onPress: () => setBusy(true), children: 'Release 9 ratings' }),
      });
    }
    render(h(Releasing));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Release 9 ratings' })));
    const region = document.querySelector<HTMLElement>('[data-component="live-announcer"]');
    expect(region?.inert === true || region?.getAttribute('aria-hidden') === 'true').toBe(false);
    expect(region?.querySelector('[aria-live="polite"]')?.textContent).toBe('Releasing…');
  });

  it('opens a form as a dialog, with its fields after the description and focus on the first', async () => {
    render(h(Dialog, {
      variant: 'form',
      isOpen: true,
      title: 'Waive this check-in',
      description: 'Waived check-ins don\'t count as missed.',
      children: h(TextField, { label: 'Reason', autoFocus: true }),
      actions: h(Fragment, null, h(Button, { slot: 'close', children: 'Cancel' }), h(Button, { variant: 'primary', children: 'Waive' })),
    }));
    const dialog = screen.getByRole('dialog', { name: 'Waive this check-in' });
    expect(describedBy(dialog)).toBe('Waived check-ins don\'t count as missed.');
    await focusOn(screen.getByRole('textbox', { name: 'Reason' }));
    const order = [...dialog.children].map((n) => n.tagName.toLowerCase() + (n.getAttribute('data-component') ? `.${n.getAttribute('data-component')}` : ''));
    expect(order).toEqual(['h2', 'div', 'div.text-field', 'div']);
  });

  it('opens a conflict as an alert dialog', () => {
    render(h(Dialog, {
      variant: 'conflict',
      isOpen: true,
      title: 'This draft was saved from another tab',
      description: 'It was saved at 10:41 IST.',
      actions: h(Fragment, null, h(Button, { autoFocus: true, children: 'Keep this one' }), h(Button, { children: 'Load that version' })),
    }));
    expect(screen.getByRole('alertdialog', { name: 'This draft was saved from another tab' })).toBeTruthy();
  });

  it('can be controlled: Escape asks the owner to close it', async () => {
    const onOpenChange = vi.fn();
    render(release({ isOpen: true, onOpenChange }));
    await focusOn(screen.getByRole('button', { name: 'Cancel' }));
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
