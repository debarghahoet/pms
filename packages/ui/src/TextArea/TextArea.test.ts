// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextArea, type TextAreaProps } from './TextArea.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

describe('TextArea (CMP-04) in its Field (CMP-20)', () => {
  it('is a multi-line text box named by its label, with the caller\'s ref', () => {
    const ref = createRef<HTMLTextAreaElement>();
    render(h(TextArea, { label: 'Add a note (optional)', ref }));
    const box = screen.getByRole('textbox', { name: 'Add a note (optional)' });
    expect(box.tagName).toBe('TEXTAREA');
    expect(ref.current).toBe(box);
    expect(box.closest('[data-component="text-area"]')).not.toBeNull();
  });

  it('adds a line on Enter, and submits its form once on Ctrl+Enter or Cmd+Enter', () => {
    const onSubmit = vi.fn((e: SubmitEvent) => e.preventDefault());
    render(h('form', { onSubmit }, h(TextArea, { label: 'Pointer 1' })));
    const box = screen.getByRole('textbox', { name: 'Pointer 1' });
    expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(true); // not prevented: the browser adds the line
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true })).toBe(false);
    fireEvent.keyDown(box, { key: 'Enter', metaKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('reads its guidance, then the caller\'s error, and marks itself invalid', () => {
    render(h(TextArea, { label: 'Concern', description: 'Say what you saw and when.', errorMessage: 'Add what you saw.' }));
    const box = screen.getByRole('textbox', { name: 'Concern' });
    expect(describedBy(box)).toEqual(['Say what you saw and when.', 'Add what you saw.']);
    expect(box.hasAttribute('data-invalid')).toBe(true);
  });

  it('fits its height to its text where the browser can\'t (no field-sizing), and leaves it alone where it can', () => {
    vi.stubGlobal('CSS', { supports: () => false }); // happy-dom's CSS.supports says yes to field-sizing
    render(h(TextArea, { label: 'Notes' }));
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Notes' });
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 124 });
    fireEvent.input(box, { target: { value: '- one\n- two\n- three\n- four\n- five' } });
    const borders = ['borderBlockStartWidth', 'borderBlockEndWidth'] as const;
    const expected = 124 + borders.reduce((sum, side) => sum + (Number.parseFloat(getComputedStyle(box)[side]) || 0), 0);
    expect(box.style.height).toBe(`${String(expected)}px`);

    cleanup();
    vi.stubGlobal('CSS', { supports: () => true });
    render(h(TextArea, { label: 'Notes' }));
    const growing = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Notes' });
    fireEvent.input(growing, { target: { value: 'a\nb\nc\nd' } });
    expect(growing.style.height).toBe('');
  });

  it('has no disabled or read-only state yet, and no length limit', () => {
    // @ts-expect-error disabled (paused mode) is decided with that mode
    const paused: TextAreaProps = { label: 'x', isDisabled: true };
    // @ts-expect-error a limit comes with the counter
    const limited: TextAreaProps = { label: 'x', maxLength: 500 };
    expect([paused.label, limited.label]).toEqual(['x', 'x']);
  });
});
