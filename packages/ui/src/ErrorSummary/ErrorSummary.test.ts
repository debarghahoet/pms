// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h, createRef } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Radio, RadioGroup } from '../RadioGroup/RadioGroup.tsx';
import { TextField } from '../TextField/TextField.tsx';
import { ErrorSummary } from './ErrorSummary.tsx';

afterEach(cleanup);

/** Stubs scrollIntoView on the Field around a control, which happy-dom doesn't lay out. */
function watchScroll(control: HTMLElement): ReturnType<typeof vi.fn> {
  const scrolled = vi.fn();
  const field = control.closest<HTMLElement>('[data-component]');
  if (field) field.scrollIntoView = scrolled;
  return scrolled;
}

describe('ErrorSummary (CMP-21)', () => {
  it('renders nothing while there are no errors', () => {
    render(h(ErrorSummary, { errors: [] }));
    expect(document.querySelector('[data-component="error-summary"]')).toBeNull();
  });

  it('is a group named by its heading, focusable from code, listing each message as a link to its field', () => {
    const ref = createRef<HTMLDivElement>();
    render(h(ErrorSummary, { ref, errors: [{ fieldId: 'pointer-1', message: 'Add at least 2 pointers.' }, { fieldId: 'date', message: 'The date must be between Mon 1 Feb and today.' }] }));
    const group = screen.getByRole('group', { name: 'There\'s a problem' });
    expect(ref.current).toBe(group);
    expect(group.getAttribute('tabindex')).toBe('-1');
    expect(within(group).getByRole('heading', { level: 2 }).querySelector('[data-icon="error"]')).not.toBeNull();
    const links = within(group).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('data-variant')])).toEqual([
      ['Add at least 2 pointers.', '#pointer-1', 'standalone'],
      ['The date must be between Mon 1 Feb and today.', '#date', 'standalone'],
    ]);
  });

  it('lists two messages for one field as two links to it', () => {
    render(h(ErrorSummary, { errors: [{ fieldId: 'pointers', message: 'Add at least 2 pointers.' }, { fieldId: 'pointers', message: 'Keep each pointer under 300 characters.' }] }));
    expect(screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Add at least 2 pointers.', '#pointers'],
      ['Keep each pointer under 300 characters.', '#pointers'],
    ]);
  });

  it('moves focus to the field and brings its whole Field into view, without navigating', () => {
    const navigate = vi.fn();
    render(h(RouterProvider, { navigate, children: [
      h(ErrorSummary, { key: 'summary', errors: [{ fieldId: 'concern', message: 'Add what you saw.' }] }),
      h(TextField, { key: 'field', id: 'concern', label: 'Concern' }),
    ] }));
    const field = screen.getByRole('textbox', { name: 'Concern' });
    const scrolled = watchScroll(field);
    expect(fireEvent.click(screen.getByRole('link', { name: 'Add what you saw.' }))).toBe(false); // default prevented
    expect(document.activeElement).toBe(field);
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('goes to the chosen radio of a group, or its first', () => {
    render(h('div', null,
      h(ErrorSummary, { errors: [{ fieldId: 'mood', message: 'Choose how it went.' }] }),
      h(RadioGroup, { id: 'mood', label: 'How did it go?', layout: 'stacked', children: [
        h(Radio, { key: 'well', value: 'well', children: 'Well' }),
        h(Radio, { key: 'mixed', value: 'mixed', children: 'Mixed' }),
      ] }),
    ));
    const first = screen.getByRole('radio', { name: 'Well' });
    watchScroll(first);
    fireEvent.click(screen.getByRole('link', { name: 'Choose how it went.' }));
    expect(document.activeElement).toBe(first);
  });
});
