// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { TextArea } from '../TextArea/TextArea.tsx';
import { Radio, RadioGroup, type RadioGroupProps } from './RadioGroup.tsx';

beforeEach(mountAnnouncer);
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

const describedBy = (el: Element): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);
const polite = (): string[] =>
  [...(document.querySelector('[data-component="live-announcer"] [aria-live="polite"]')?.children ?? [])].map((n) => n.textContent ?? '');

// 09 SCR-04: "Concern raised?" No · Yes, No pre-selected (UX-04); Yes reveals the follow-up
const concern = (extra: Partial<RadioGroupProps> = {}): ReactElement =>
  h(RadioGroup, {
    label: 'Concern raised?',
    defaultValue: 'no',
    reveal: { when: 'yes', label: 'What needs to change, and by when?', field: h(TextArea, { label: 'What needs to change, and by when?' }) },
    children: [h(Radio, { key: 'no', value: 'no', children: 'No' }), h(Radio, { key: 'yes', value: 'yes', children: 'Yes' })],
    ...extra,
  });

describe('RadioGroup (CMP-06) in its Field (CMP-20)', () => {
  it('is a radio group named by its label, with the default chosen, inline by default', () => {
    render(concern());
    const group = screen.getByRole('radiogroup', { name: 'Concern raised?' });
    expect(within(group).getAllByRole('radio').map((r) => [r.getAttribute('value'), (r as HTMLInputElement).checked])).toEqual([['no', true], ['yes', false]]);
    expect(group.dataset['layout']).toBe('inline');
    expect(group.closest('[data-component="radio-group"]')).not.toBeNull();
  });

  it('reveals its field right after the group when the named option is chosen, announced, with focus left on the radio', async () => {
    const onChange = vi.fn();
    render(concern({ onChange }));
    expect(screen.queryByRole('textbox')).toBeNull();
    const yes = screen.getByRole('radio', { name: 'Yes' });
    act(() => yes.focus());
    act(() => fireEvent.click(yes));
    expect(onChange).toHaveBeenCalledWith('yes');
    const field = screen.getByRole('textbox', { name: 'What needs to change, and by when?' });
    const group = screen.getByRole('radiogroup');
    expect(group.contains(field)).toBe(false);
    expect(group.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(yes);
    await waitFor(() => expect(polite()).toEqual(['What needs to change, and by when? added']));

    act(() => fireEvent.click(screen.getByRole('radio', { name: 'No' })));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('moves and chooses with the arrow keys (09 §10.3), revealing the field the same way', async () => {
    render(concern());
    const group = screen.getByRole('radiogroup');
    expect(group.getAttribute('aria-orientation')).toBe('horizontal');
    const no = screen.getByRole('radio', { name: 'No' });
    act(() => no.focus());
    act(() => fireEvent.keyDown(no, { key: 'ArrowRight' }));
    const yes = screen.getByRole<HTMLInputElement>('radio', { name: 'Yes' });
    expect([yes.checked, document.activeElement === yes]).toEqual([true, true]);
    expect(screen.getByRole('textbox', { name: 'What needs to change, and by when?' })).toBeTruthy();
    await waitFor(() => expect(polite()).toEqual(['What needs to change, and by when? added']));
  });

  it('shows the field at once, with no announcement, when the chosen value already reveals it', () => {
    render(concern({ value: 'yes' }));
    expect(screen.getByRole('textbox', { name: 'What needs to change, and by when?' })).toBeTruthy();
    expect(polite()).toEqual([]);
  });

  it('stacks options with descriptions, each read as its radio\'s description', () => {
    render(h(RadioGroup, {
      label: 'Global mode',
      layout: 'stacked',
      defaultValue: 'normal',
      children: [
        h(Radio, { key: 'n', value: 'normal', description: 'Everyone can read and write as usual.', children: 'Normal' }),
        h(Radio, { key: 'r', value: 'read-only', description: 'Everyone can read; changes are paused.', children: 'Read-only' }),
      ],
    }));
    expect(screen.getByRole('radiogroup').dataset['layout']).toBe('stacked');
    expect(describedBy(screen.getByRole('radio', { name: 'Read-only' }))).toEqual(['Everyone can read; changes are paused.']);
  });

  it('reads the caller\'s error and marks the group invalid', () => {
    render(concern({ defaultValue: null, errorMessage: 'Choose whether a concern was raised.' }));
    const group = screen.getByRole('radiogroup');
    expect(group.hasAttribute('data-invalid')).toBe(true);
    expect(describedBy(group)).toEqual(['Choose whether a concern was raised.']);
  });

  it('has no disabled or read-only state yet', () => {
    // @ts-expect-error disabled (paused mode) is decided with that mode
    const paused: RadioGroupProps = { label: 'x', children: null, isDisabled: true };
    expect(paused.label).toBe('x');
  });
});
