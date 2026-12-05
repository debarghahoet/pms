// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, createRef } from 'react';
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

    it('does nothing on click or Enter', () => {
      const onPress = vi.fn();
      const onPressStart = vi.fn();
      const b = disabled({ onPress, onPressStart });
      press(b);
      expect(onPress).not.toHaveBeenCalled();
      expect(onPressStart).not.toHaveBeenCalled();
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
      expect(b.getAttribute('type')).toBe('button');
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

    it('leaves it to React Aria when the button has focus, so it is said once', () => {
      const { rerender } = render(at(false));
      const b = screen.getByRole('button');
      act(() => b.focus());
      rerender(at(true));
      expect(polite()).toEqual([]);
      expect(document.querySelector(`[data-live-announcer] [aria-labelledby="${b.id}"]`)).not.toBeNull();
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
