// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { ActionBar, type ActionBarProps, DOCK_OFFSET_PROPERTY } from './ActionBar.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function bar(extra: Partial<ActionBarProps> = {}): ReactElement {
  return h(ActionBar, {
    children: [
      h(Button, { key: 'submit', type: 'submit', variant: 'primary', children: 'Submit' }),
      h(Button, { key: 'next', type: 'submit', children: 'Submit and start next' }),
    ],
    ...extra,
  });
}

const root = document.documentElement;

describe('ActionBar (CMP-22)', () => {
  it('is a group named "Form actions", in reading order: status, the actions with the primary first, the hint, the far end', () => {
    render(bar({ status: 'Saved 10:42 IST', hint: 'Ctrl+Enter submits', end: h(Button, { variant: 'quiet', children: 'Discard draft' }) }));
    const group = screen.getByRole('group', { name: 'Form actions' });
    expect(group.closest('[data-component="action-bar"]')?.getAttribute('data-position')).toBe('sticky');
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Submit', 'Submit and start next', 'Discard draft']);
    expect(group.textContent).toBe('Saved 10:42 ISTSubmitSubmit and start nextCtrl+Enter submitsDiscard draft');
  });

  it('reserves the status line as a polite status region, there before its words, and keeps it as they change', () => {
    const { rerender } = render(bar({ status: '' }));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    rerender(bar({ status: 'Saving…' }));
    rerender(bar({ status: 'Not saved: retrying' }));
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('Not saved: retrying');
  });

  it('has no status line for a form without autosave', () => {
    render(bar({ position: 'static' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('group').closest('[data-component="action-bar"]')?.getAttribute('data-position')).toBe('static');
  });

  it('writes the sticky bar\'s measured height to --dock-offset on the root, and removes it on unmount', () => {
    let measured: (() => void) | undefined;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        measured = callback;
      }
      observe(): void {}
      disconnect(): void {}
    });
    const { unmount } = render(bar({ status: '' }));
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('0px');
    screen.getByRole('group').getBoundingClientRect = () => DOMRect.fromRect({ width: 640, height: 89 });
    act(() => measured?.());
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('89px');
    unmount();
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('');
  });

  it('lifts nothing when static: its offset stays 0', () => {
    const observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect(): void {}
    });
    render(bar({ position: 'static' }));
    expect(root.style.getPropertyValue(DOCK_OFFSET_PROPERTY)).toBe('0px');
    expect(observe).not.toHaveBeenCalled();
  });

  it('sticks on the window\'s bottom edge whatever the notice bar does, so a notice never moves it (11 §11.7 rule 7)', async () => {
    const [sticky, narrow, ...more] = declarations(await moduleCss(new URL('./ActionBar.module.css', import.meta.url)), '.root[data-position="sticky"]');
    expect(sticky).toMatch(/position:\s*sticky;\s*inset-block-end:\s*0;/);
    expect(narrow).toMatch(/position:\s*static;/); // below 600 px the bar inside it is fixed instead
    expect(narrow).not.toMatch(/inset-block-end/);
    expect(more).toEqual([]);
  });
});
