// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextField } from './TextField.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

describe('TextField (CMP-03) in its Field (CMP-20)', () => {
  it('is a native input named by its <label for>, text and md by default, with the ref on the input', () => {
    const ref = createRef<HTMLInputElement>();
    render(h(TextField, { label: 'Access code', ref }));
    const input = screen.getByRole('textbox', { name: 'Access code' });
    expect(input.tagName).toBe('INPUT');
    expect(input.getAttribute('type')).toBe('text');
    expect(ref.current).toBe(input);
    expect(document.querySelector(`label[for="${input.id}"]`)?.textContent).toBe('Access code');
    expect(input.dataset['size']).toBe('md');
    expect(input.closest('[data-component="text-field"]')).not.toBeNull();
  });

  it('reads its guidance as its description, between the label and the input', () => {
    render(h(TextField, { label: 'Access code', description: 'From the staging runbook.' }));
    const input = screen.getByRole('textbox');
    expect(describedBy(input)).toEqual(['From the staging runbook.']);
    const order = [...input.closest('[data-component="text-field"]')!.children].map((n) => n.tagName);
    expect(order).toEqual(['LABEL', 'SPAN', 'INPUT']);
  });

  describe('invalid (12 §3.0.2, LS-9)', () => {
    it('is valid, with no error node, until the caller gives an error', () => {
      render(h(TextField, { label: 'Access code' }));
      const input = screen.getByRole('textbox');
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(input.closest('[data-component="text-field"]')!.querySelector('[data-icon="error"]')).toBeNull();
    });

    it('marks the input invalid and shows the error after it, with the shape, read after the guidance', () => {
      render(h(TextField, {
        label: 'Access code',
        description: 'From the staging runbook.',
        errorMessage: 'That access code isn\'t right. Check it and try again.',
      }));
      const input = screen.getByRole('textbox');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(describedBy(input)).toEqual(['From the staging runbook.', 'That access code isn\'t right. Check it and try again.']);
      const field = input.closest('[data-component="text-field"]')!;
      expect(field.lastElementChild?.querySelector('svg[aria-hidden="true"][data-icon="error"]')).not.toBeNull();
      expect(field.lastElementChild?.previousElementSibling).toBe(input);
    });

    it('takes its error from the caller only: the browser never blocks a submit, and required is aria-required', () => {
      const onSubmit = vi.fn((e: Event) => e.preventDefault());
      render(h('form', { onSubmit }, h(TextField, { label: 'Access code', isRequired: true }), h('button', { type: 'submit' }, 'Sign in')));
      const input = screen.getByRole('textbox');
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(input.hasAttribute('required')).toBe(false);
      act(() => fireEvent.click(screen.getByRole('button')));
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(input.hasAttribute('aria-invalid')).toBe(false); // nothing validated on its own
    });
  });

  it('offers search, url (with its keyboard) and password, which password managers fill (08 §A4.1a)', () => {
    const { unmount } = render(h(TextField, { label: 'Find a person', type: 'search' }));
    expect(screen.getByRole('searchbox').getAttribute('type')).toBe('search');
    unmount();

    const url = render(h(TextField, { label: 'Evidence link', type: 'url' }));
    const link = screen.getByRole('textbox');
    expect([link.getAttribute('type'), link.getAttribute('inputmode')]).toEqual(['url', 'url']);
    url.unmount();

    render(h(TextField, { label: 'Access code', type: 'password', autoComplete: 'current-password', name: 'accessCode' }));
    const secret = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    expect([secret.getAttribute('autocomplete'), secret.getAttribute('name')]).toEqual(['current-password', 'accessCode']);
    expect(document.querySelector(`label[for="${secret.id}"]`)?.textContent).toBe('Access code');
  });

  it('never sets maxlength, so pasted text is never cut (CMP-03)', () => {
    render(h(TextField, { label: 'Reason' }));
    expect(screen.getByRole('textbox').hasAttribute('maxlength')).toBe(false);
    // @ts-expect-error there is no maxLength: the counter and the message say what is over
    h(TextField, { label: 'Reason', maxLength: 300 });
  });

  it('is controlled through value and onChange', () => {
    function Controlled(): ReturnType<typeof h> {
      const [value, setValue] = useState('');
      return h('div', null, h(TextField, { label: 'Access code', value, onChange: setValue }), h('output', null, value));
    }
    render(h(Controlled));
    act(() => fireEvent.change(screen.getByRole('textbox'), { target: { value: 'pasted-code' } }));
    expect(document.querySelector('output')?.textContent).toBe('pasted-code');
  });

  it('offers sm for table rows', () => {
    render(h(TextField, { label: 'Target', size: 'sm' }));
    expect(screen.getByRole('textbox').dataset['size']).toBe('sm');
  });
});
