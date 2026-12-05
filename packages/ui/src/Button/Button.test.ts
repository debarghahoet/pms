// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Fragment, type ReactElement, createElement as h, createRef } from 'react';
import { Dialog, DialogTrigger, Menu, MenuItem, MenuTrigger, Modal, Popover } from 'react-aria-components';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { Button } from './Button.tsx';

beforeEach(mountAnnouncer);
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

const polite = (): string[] =>
  [...document.querySelectorAll('[data-component="live-announcer"] [aria-live="polite"] > div')].map((n) => n.textContent ?? '');

function press(el: HTMLElement): void {
  act(() => fireEvent.click(el));
  act(() => fireEvent.keyDown(el, { key: 'Enter' }));
  act(() => fireEvent.keyUp(el, { key: 'Enter' }));
}

describe('Button (CMP-01)', () => {
  it('is a native button named by its visible label, secondary and md by default', () => {
    const ref = createRef<HTMLButtonElement>();
    render(h(Button, { ref, children: 'Release 9 ratings' }));
    const b = screen.getByRole('button', { name: 'Release 9 ratings' });
    expect(b.tagName).toBe('BUTTON');
    expect(b.getAttribute('type')).toBe('button');
    expect(ref.current).toBe(b);
    expect([b.dataset['component'], b.dataset['variant'], b.dataset['size']]).toEqual(['button', 'secondary', 'md']);
  });

  it('offers the four variants and three sizes as data attributes', () => {
    for (const variant of ['primary', 'secondary', 'quiet', 'danger'] as const) {
      for (const size of ['sm', 'md', 'lg'] as const) {
        const { unmount } = render(h(Button, { variant, size, children: 'Submit' }));
        const b = screen.getByRole('button');
        expect([b.dataset['variant'], b.dataset['size']]).toEqual([variant, size]);
        unmount();
      }
    }
  });

  it('presses on click and on Enter', () => {
    const onPress = vi.fn();
    render(h(Button, { onPress, children: 'Acknowledge' }));
    press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  describe('disabled with a reason (12 §3.0.2)', () => {
    function disabled(extra: Record<string, unknown> = {}): HTMLElement {
      render(
        h('div', null,
          h(Button, { disabledReasonId: 'why', children: 'Release 9 ratings', ...extra }),
          h('p', { id: 'why' }, 'Ratings release on 1 March.'),
        ),
      );
      return screen.getByRole('button', { name: 'Release 9 ratings' });
    }

    it('uses aria-disabled, not the disabled attribute, and is described by its reason', () => {
      const b = disabled({ 'aria-describedby': 'hint' });
      expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(b.hasAttribute('disabled')).toBe(false);
      expect(b.getAttribute('aria-describedby')).toBe('hint why');
    });

    it('stays focusable, so keyboard and screen-reader users reach the reason', () => {
      const b = disabled();
      act(() => b.focus());
      expect(document.activeElement).toBe(b);
    });

    it('does nothing on pointer, click or Enter, which press an enabled one', () => {
      const inputs = (el: HTMLElement): void => {
        act(() => fireEvent.pointerDown(el, { pointerType: 'mouse', pointerId: 1, button: 0 }));
        act(() => fireEvent.pointerUp(el, { pointerType: 'mouse', pointerId: 1, button: 0 }));
        press(el);
        act(() => fireEvent.click(el.firstElementChild ?? el)); // a real pointer lands on the label, not the button
      };
      const on = { onPress: vi.fn(), onPressStart: vi.fn() };
      const { unmount } = render(h(Button, { ...on, children: 'Release 9 ratings' }));
      inputs(screen.getByRole('button'));
      expect([on.onPressStart.mock.calls.length > 0, on.onPress.mock.calls.length > 0]).toEqual([true, true]);
      unmount();

      const off = { onPress: vi.fn(), onPressStart: vi.fn() };
      inputs(disabled(off));
      expect(off.onPressStart).not.toHaveBeenCalled();
      expect(off.onPress).not.toHaveBeenCalled();
    });

    it('presses again once it is enabled, on the same element', () => {
      const onPress = vi.fn();
      const reason = h('p', { id: 'why' }, 'Ratings release on 1 March.');
      const { rerender } = render(h('div', null, h(Button, { disabledReasonId: 'why', onPress, children: 'Release' }), reason));
      const b = screen.getByRole('button');
      act(() => fireEvent.click(b.firstElementChild ?? b));
      rerender(h('div', null, h(Button, { onPress, children: 'Release' }), reason));
      expect(screen.getByRole('button')).toBe(b);
      expect(b.hasAttribute('aria-disabled')).toBe(false);
      act(() => fireEvent.click(b.firstElementChild ?? b));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('does not open the dialog or menu it triggers, though React Aria hands it their press through context', () => {
      const dialog = (button: ReactElement): ReactElement =>
        h(DialogTrigger, null, button, h(Modal, null, h(Dialog, { 'aria-label': 'Confirm' }, 'Release 9 ratings?')));
      const menu = (button: ReactElement): ReactElement =>
        h(MenuTrigger, null, button, h(Popover, null, h(Menu, { 'aria-label': 'More' }, h(MenuItem, null, 'Export'))));
      const act$ = (b: HTMLElement, input: string): void => {
        if (input === 'click') act(() => fireEvent.click(b));
        else {
          act(() => fireEvent.keyDown(b, { key: input }));
          act(() => fireEvent.keyUp(b, { key: input }));
        }
      };
      const cases = [[dialog, 'dialog', ['click', 'Enter', ' ']], [menu, 'menu', ['click', 'Enter', ' ', 'ArrowDown']]] as const;
      for (const [wrap, role, inputs] of cases) {
        for (const input of inputs) {
          const control = render(wrap(h(Button, { children: 'Release' })));
          act$(screen.getByRole('button'), input);
          expect(screen.queryByRole(role), `the control: an enabled trigger opens its ${role} on ${input}`).not.toBeNull();
          control.unmount();

          const { unmount } = render(
            h('div', null, wrap(h(Button, { disabledReasonId: 'why', children: 'Release' })), h('p', { id: 'why' }, 'Not before 1 March.')),
          );
          act$(screen.getByRole('button'), input);
          expect(screen.queryByRole(role), `${role} on ${input}`).toBeNull();
          unmount();
        }
      }
    });

    it('lets Escape through, so the dialog around it still closes', () => {
      render(
        h(DialogTrigger, {
          defaultOpen: true,
          children: h(Fragment, null,
            h(Button, { children: 'Open' }),
            h(Modal, null,
              h(Dialog, { 'aria-label': 'Release' },
                h(Button, { disabledReasonId: 'why', children: 'Release 9 ratings' }),
                h('p', { id: 'why' }, 'Not before 1 March.'),
              ),
            ),
          ),
        }),
      );
      const b = screen.getByRole('button', { name: 'Release 9 ratings' });
      act(() => b.focus());
      act(() => fireEvent.keyDown(b, { key: 'Escape' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('does not submit its form', () => {
      const onSubmit = vi.fn((e: Event) => e.preventDefault());
      const { unmount } = render(h('form', { onSubmit }, h(Button, { type: 'submit', children: 'Submit' })));
      act(() => fireEvent.click(screen.getByRole('button')));
      expect(onSubmit).toHaveBeenCalledTimes(1); // the control: an enabled submit button does submit here
      unmount();

      render(
        h('form', { onSubmit },
          h(Button, { type: 'submit', disabledReasonId: 'why', children: 'Submit' }),
          h('p', { id: 'why' }, 'Fill in every rating first.'),
        ),
      );
      const b = screen.getByRole('button');
      act(() => fireEvent.click(b));
      // the type stays: the form's implicit submission clicks its default button, and that click is cancelled too
      expect(b.getAttribute('type')).toBe('submit');
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
  });

  describe('pending (09 §3.7, 11 §11.12)', () => {
    const at = (isPending: boolean, onPress = vi.fn()) =>
      h(Button, { isPending, pendingLabel: 'Saving…', onPress, children: 'Save draft' });

    it('keeps the same element and both cells, hides the label in place and names itself by the pending text', () => {
      const onPress = vi.fn();
      const { rerender } = render(at(false, onPress));
      const b = screen.getByRole('button', { name: 'Save draft' });
      const [label, busy] = [...b.children];
      expect(label?.getAttribute('aria-hidden')).toBeNull();
      expect(busy?.getAttribute('aria-hidden')).toBe('true');
      expect(busy?.hasAttribute('data-motion')).toBe(false);

      rerender(at(true, onPress));
      expect(screen.getByRole('button', { name: 'Saving…' })).toBe(b);
      expect([...b.children].slice(0, 2)).toEqual([label, busy]);
      expect(label?.getAttribute('aria-hidden')).toBe('true');
      expect(label?.textContent).toBe('Save draft'); // still there, so it keeps its width
      expect(busy?.getAttribute('aria-hidden')).toBeNull();
      expect(busy?.getAttribute('data-motion')).toBe('spin');
      expect(b.hasAttribute('data-pending')).toBe(true);
      expect(b.getAttribute('aria-disabled')).toBe('true');
      press(b);
      expect(onPress).not.toHaveBeenCalled();
    });

    it('speaks the pending text politely when the button does not have focus', () => {
      const { rerender } = render(at(false));
      rerender(at(true));
      expect(polite()).toEqual(['Saving…']);
    });

    it('speaks it politely with focus too, and React Aria says nothing, so it is said once (CMP-01, CMP-19)', () => {
      const { rerender } = render(at(false));
      const b = screen.getByRole('button');
      act(() => b.focus());
      rerender(at(true));
      expect(document.activeElement).toBe(b); // focus stays through pending
      expect(polite()).toEqual(['Saving…']);
      expect(document.querySelector(`[data-live-announcer] [aria-labelledby="${b.id}"]`)).toBeNull();
    });

    it('does not submit its form while pending', () => {
      const onSubmit = vi.fn((e: Event) => e.preventDefault());
      render(h('form', { onSubmit }, h(Button, { type: 'submit', isPending: true, pendingLabel: 'Submitting…', children: 'Submit' })));
      act(() => fireEvent.click(screen.getByRole('button')));
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('presses again once it is idle', () => {
      const onPress = vi.fn();
      const { rerender } = render(at(true, onPress));
      rerender(at(false, onPress));
      const b = screen.getByRole('button', { name: 'Save draft' });
      expect([b.hasAttribute('aria-disabled'), b.hasAttribute('data-pending')]).toEqual([false, false]);
      act(() => fireEvent.click(b));
      expect(onPress).toHaveBeenCalledTimes(1);
    });
  });

  it('types: pending needs its text, and disabling needs a reason', () => {
    // @ts-expect-error pendingLabel is required with isPending
    h(Button, { isPending: true, children: 'Save draft' });
    // @ts-expect-error there is no isDisabled: give disabledReasonId
    h(Button, { isDisabled: true, children: 'Release' });
    // @ts-expect-error nor a bare aria-disabled
    h(Button, { 'aria-disabled': true, children: 'Release' });
  });
});
