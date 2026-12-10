// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Checkbox, CheckboxGroup, type CheckboxGroupProps, type CheckboxProps } from './Checkbox.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

function share(extra: Partial<CheckboxProps> = {}): ReactElement {
  return h(Checkbox, { label: 'Share with my manager', ...extra });
}

describe('Checkbox', () => {
  it('sits on a 36 row on its own, and on the 32 content box of a table cell, so a row holding one is 44 like the rest', async () => {
    const source = await moduleCss(new URL('./Checkbox.module.css', import.meta.url));
    expect(declarations(source, '.option').join('\n')).toMatch(/min-block-size:\s*var\(--size-control-md\);/);
    expect(declarations(source, '[data-component="data-table"] .option').join('\n')).toMatch(/min-block-size:\s*var\(--size-control-sm\);/);
  });

  it('is a native checkbox named by its words, which are part of the target', () => {
    render(share());
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Share with my manager' });
    expect(box.checked).toBe(false);
    expect(box.closest('label')?.textContent).toBe('Share with my manager');
    expect(box.closest('[data-component="checkbox"]')).not.toBeNull();
  });

  it('ticks on a press of its words, reports it, and marks the row selected', () => {
    const onChange = vi.fn();
    render(share({ onChange }));
    const box = screen.getByRole<HTMLInputElement>('checkbox');
    act(() => fireEvent.click(screen.getByText('Share with my manager')));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(box.checked).toBe(true);
    expect(box.closest('label')?.hasAttribute('data-selected')).toBe(true);
  });

  it('follows the caller when controlled', () => {
    const onChange = vi.fn();
    const view = render(share({ isSelected: true, onChange }));
    const box = screen.getByRole<HTMLInputElement>('checkbox');
    act(() => fireEvent.click(box));
    expect(onChange).toHaveBeenCalledWith(false);
    expect(box.checked).toBe(true);
    view.rerender(share({ isSelected: false, onChange }));
    expect(box.checked).toBe(false);
  });

  it('draws both marks at all times, and says "some" with a dash, not a tick', () => {
    render(share({ isIndeterminate: true }));
    const box = screen.getByRole<HTMLInputElement>('checkbox');
    expect(box.indeterminate).toBe(true);
    const row = box.closest('label')!;
    expect(row.hasAttribute('data-indeterminate')).toBe(true);
    expect(row.querySelectorAll('svg path')).toHaveLength(2); // swapped by visibility, so nothing changes size
  });

  it('reads its guidance, then the caller\'s error, and marks itself invalid', () => {
    render(share({ description: 'They see the note and your rating.', errorMessage: 'Confirm before you submit.' }));
    const box = screen.getByRole('checkbox');
    expect(describedBy(box)).toEqual(['They see the note and your rating.', 'Confirm before you submit.']);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.closest('[data-component="checkbox"]')?.querySelector('[data-icon="error"]')).not.toBeNull();
  });

  it('has no description and no error line without them', () => {
    render(share());
    const box = screen.getByRole('checkbox');
    expect(box.getAttribute('aria-describedby')).toBeNull();
    expect(box.getAttribute('aria-invalid')).toBeNull();
    expect(box.closest('[data-component="checkbox"]')?.children).toHaveLength(1);
  });
});

describe('CheckboxGroup in Field (CMP-20)', () => {
  function reviewers(extra: Partial<CheckboxGroupProps> = {}): ReactElement {
    return h(CheckboxGroup, {
      label: 'Ask for feedback from',
      children: [
        h(Checkbox, { key: 'peers', value: 'peers', label: 'Peers', description: 'People on the same team.' }),
        h(Checkbox, { key: 'reports', value: 'reports', label: 'Direct reports' }),
      ],
      ...extra,
    });
  }

  it('is a group named by its label, holding its checkboxes', () => {
    render(reviewers());
    const group = screen.getByRole('group', { name: 'Ask for feedback from' });
    expect(within(group).getAllByRole('checkbox').map((c) => (c as HTMLInputElement).value)).toEqual(['peers', 'reports']);
    expect(group.getAttribute('data-component')).toBe('checkbox-group');
  });

  it('holds the chosen values and reports them', () => {
    const onChange = vi.fn();
    render(reviewers({ defaultValue: ['peers'], onChange }));
    const [peers, reports] = screen.getAllByRole<HTMLInputElement>('checkbox');
    expect([peers?.checked, reports?.checked]).toEqual([true, false]);
    act(() => fireEvent.click(reports!));
    expect(onChange).toHaveBeenCalledWith(['peers', 'reports']);
  });

  it('shows one error for the group, read on every checkbox after the group\'s guidance, and each keeps its own guidance', () => {
    render(reviewers({ description: 'Choose at least one.', errorMessage: 'Choose who to ask.' }));
    const group = screen.getByRole('group');
    expect(group.hasAttribute('data-invalid')).toBe(true);
    expect(group.querySelectorAll('[data-icon="error"]')).toHaveLength(1);
    const [peers, reports] = screen.getAllByRole('checkbox');
    expect(describedBy(peers!)).toContain('People on the same team.');
    expect(describedBy(peers!)).toContain('Choose who to ask.');
    expect(describedBy(reports!)).toContain('Choose who to ask.');
    expect(peers!.getAttribute('aria-invalid')).toBe('true');
  });
});
