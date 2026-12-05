// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Fragment, type ReactElement, createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { Select, SelectItem } from '../Select/Select.tsx';
import { SessionDialog, type SessionDialogProps, type SessionStatus, formatCountdown } from './SessionDialog.tsx';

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

const focusOn = (el: HTMLElement): Promise<void> => waitFor(() => expect(document.activeElement).toBe(el));
const escape = (): void => {
  act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
};
const describedBy = (el: HTMLElement): string =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`).join(' | ');
const buttons = (dialog: HTMLElement): string[] => within(dialog).getAllByRole('button').map((b) => b.textContent);
// every message is its own node in the polite region, so the newest is the last child
const polite = (): string[] =>
  [...(document.querySelector('[data-component="live-announcer"] [aria-live="polite"]')?.children ?? [])].map((n) => n.textContent ?? '');

const idle = (extra: Partial<Extract<SessionDialogProps, { variant: 'idle-warning' }>> = {}): ReactElement =>
  h(SessionDialog, { variant: 'idle-warning', isOpen: true, secondsLeft: 102, onStaySignedIn: () => undefined, ...extra });

const stepUp = (status: SessionStatus = 'ready', extra: Record<string, unknown> = {}): ReactElement =>
  h(SessionDialog, {
    variant: 'step-up',
    isOpen: true,
    status,
    reason: 'Approving access to someone\'s records needs a fresh sign-in. A new tab will open.',
    continueLabel: 'Continue to the identity provider',
    onContinue: () => undefined,
    onCancel: () => undefined,
    ...extra,
  });

describe('SessionDialog (CMP-56)', () => {
  it('warns before the idle limit as an alert dialog, with focus on "Stay signed in"', async () => {
    const onStaySignedIn = vi.fn();
    render(idle({ onStaySignedIn }));
    const dialog = screen.getByRole('alertdialog', { name: 'Stay signed in?' });
    expect(describedBy(dialog)).toBe('You\'ll be signed out in 2 minutes because you\'ve been inactive.');
    const stay = within(dialog).getByRole('button', { name: 'Stay signed in' });
    await focusOn(stay);
    act(() => fireEvent.click(stay));
    expect(onStaySignedIn).toHaveBeenCalledTimes(1);
  });

  it('shows the shell\'s countdown in a reserved line that is not a live region, and Escape doesn\'t dismiss it', () => {
    const { rerender } = render(idle());
    const time = screen.getByText('1:42');
    expect(time.closest('p')?.textContent).toBe('Time left: 1:42');
    expect(time.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    rerender(idle({ secondsLeft: 9.2 }));
    expect(time.textContent).toBe('0:10');
    escape();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect([formatCountdown(120), formatCountdown(0.4), formatCountdown(-3)]).toEqual(['2:00', '0:01', '0:00']);
  });

  it('closes an open popover as it opens, takes focus, and gives it back to the popover\'s trigger when it closes', async () => {
    function Page({ warn }: { warn: boolean }): ReactElement {
      return h(Fragment, null,
        h(Select, { label: 'Persona', placeholder: 'Choose a persona', children: [h(SelectItem, { key: 'a', id: 'a', children: 'An engineer' }), h(SelectItem, { key: 'b', id: 'b', children: 'Their manager' })] }),
        h(SessionDialog, { variant: 'idle-warning', isOpen: warn, secondsLeft: 120, onStaySignedIn: () => undefined }),
      );
    }
    const { rerender } = render(h(Page, { warn: false }));
    const trigger = screen.getByRole('button', { name: /Persona/ });
    act(() => fireEvent.click(trigger));
    expect(screen.getByRole('listbox')).toBeTruthy();

    rerender(h(Page, { warn: true }));
    expect(screen.queryByRole('listbox')).toBeNull();
    await focusOn(screen.getByRole('button', { name: 'Stay signed in' }));

    rerender(h(Page, { warn: false }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await focusOn(trigger);
  });

  it('after the session ends, keeps the text and offers to copy it, least destructive first, focus on signing in again', async () => {
    const onCopyText = vi.fn();
    render(h(SessionDialog, { variant: 'ended', isOpen: true, onSignInAgain: () => undefined, onCopyText }));
    const dialog = screen.getByRole('alertdialog', { name: 'Session ended' });
    expect(describedBy(dialog)).toBe('Your session ended, so we couldn\'t save your last change. It\'s still here. Sign in again in a new tab and we\'ll save it.');
    expect(buttons(dialog)).toEqual(['Copy text', 'Sign in again']);
    await focusOn(within(dialog).getByRole('button', { name: 'Sign in again' }));
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: 'Copy text' })));
    expect(onCopyText).toHaveBeenCalledTimes(1);
    escape();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });

  it('says while it waits for the other tab and when sign-in didn\'t finish, in the same reserved line, each announced once', async () => {
    const { rerender } = render(stepUp('ready'));
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm it\'s you' });
    const line = dialog.querySelector('p');
    expect(line?.textContent).toBe('');

    rerender(stepUp('waiting'));
    expect(dialog.querySelector('p')).toBe(line);
    expect(line?.textContent).toBe('Waiting for the new tab…');
    await waitFor(() => expect(polite()).toEqual(['Waiting for the new tab…']));

    rerender(stepUp('failed'));
    expect(dialog.querySelector('p')).toBe(line);
    expect(line?.textContent).toBe('Sign-in didn\'t finish. Try again.');
    expect(line?.querySelector('[data-icon="error"]')).not.toBeNull();
    await waitFor(() => expect(polite()).toEqual(['Waiting for the new tab…', 'Sign-in didn\'t finish. Try again.']));
  });

  it('asks for a step-up with the caller\'s reason and provider label; Escape cancels', async () => {
    const onCancel = vi.fn();
    render(stepUp('ready', { onCancel }));
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm it\'s you' });
    expect(describedBy(dialog)).toBe('Approving access to someone\'s records needs a fresh sign-in. A new tab will open.');
    expect(buttons(dialog)).toEqual(['Cancel', 'Continue to the identity provider']);
    await focusOn(within(dialog).getByRole('button', { name: 'Continue to the identity provider' }));
    escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('warns before the 8-hour limit, and when another account signed in', () => {
    const onDismiss = vi.fn();
    const { rerender } = render(h(SessionDialog, { variant: 'absolute-warning', isOpen: true, onSignInAgain: () => undefined, onDismiss }));
    const warning = screen.getByRole('alertdialog', { name: 'Sign in again now?' });
    expect(buttons(warning)).toEqual(['Not now', 'Sign in again now']);
    act(() => fireEvent.click(within(warning).getByRole('button', { name: 'Not now' })));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    rerender(h(SessionDialog, { variant: 'account', isOpen: true, onReload: () => undefined, onTryDifferentAccount: () => undefined }));
    const account = screen.getByRole('alertdialog', { name: 'Signed in as someone else' });
    expect(buttons(account)).toEqual(['Try a different account', 'Reload page']);
  });

  it('needs the caller to name the identity provider: the kit holds no provider name', () => {
    // @ts-expect-error continueLabel is required for a step-up
    const missing: SessionDialogProps = { variant: 'step-up', isOpen: false, reason: 'r', onContinue: () => undefined, onCancel: () => undefined };
    expect(missing.variant).toBe('step-up');
  });
});
