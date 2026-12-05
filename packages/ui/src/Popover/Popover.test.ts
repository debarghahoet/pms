// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { Button, Dialog, DialogTrigger } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Popover, closeOpenPopovers } from './Popover.tsx';

afterEach(cleanup);

function open(): HTMLElement {
  render(
    h(DialogTrigger, null,
      h(Button, null, 'Filters'),
      h(Popover, { placement: 'bottom' }, h(Dialog, { 'aria-label': 'Filters' }, h('p', null, 'Synthetic content'))),
    ),
  );
  const trigger = screen.getByRole('button', { name: 'Filters' });
  act(() => trigger.focus()); // the person's focus, which the popover returns to
  act(() => fireEvent.click(trigger));
  const surface = document.querySelector<HTMLElement>('[data-component="popover"]');
  if (!surface) throw new Error('the popover did not open');
  return surface;
}

describe('Popover (CMP-15)', () => {
  it('is closed until its trigger opens it', () => {
    render(h(DialogTrigger, null, h(Button, null, 'Filters'), h(Popover, null, h(Dialog, { 'aria-label': 'Filters' }, 'x'))));
    expect(document.querySelector('[data-component="popover"]')).toBeNull();
  });

  it('opens on the trigger, holds the owner\'s content, and reports its placement', () => {
    const surface = open();
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeTruthy();
    expect(surface.textContent).toBe('Synthetic content');
    expect(surface.getAttribute('data-placement')).toBe('bottom');
  });

  it('stacks at --z-popover, not React Aria\'s inline 100000 (11 §7.3)', () => {
    expect(open().style.zIndex).toBe('var(--z-popover)');
  });

  it('is an overlay: it renders outside the trigger\'s flow, so it pushes no content (CMP-15 layout shift)', () => {
    const surface = open();
    const trigger = screen.getByRole('button', { name: 'Filters' });
    expect(trigger.parentElement?.contains(surface)).toBe(false);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    open();
    act(() => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Filters' })));
  });

  describe('closeOpenPopovers (for SessionDialog, CMP-56)', () => {
    it('closes a popover its trigger opened, and leaves nothing to close afterwards', () => {
      open();
      act(() => closeOpenPopovers());
      expect(document.querySelector('[data-component="popover"]')).toBeNull();
      expect(() => act(() => closeOpenPopovers())).not.toThrow();
    });

    it('asks a controlled popover\'s owner to close it', () => {
      const onOpenChange = vi.fn();
      const anchor = { current: document.body };
      render(h(Popover, { isOpen: true, onOpenChange, triggerRef: anchor }, h(Dialog, { 'aria-label': 'Filters' }, 'x')));
      act(() => closeOpenPopovers());
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('does nothing to a closed popover', () => {
      const onOpenChange = vi.fn();
      render(h(Popover, { isOpen: false, onOpenChange, triggerRef: { current: document.body } }, 'x'));
      act(() => closeOpenPopovers());
      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });
});
