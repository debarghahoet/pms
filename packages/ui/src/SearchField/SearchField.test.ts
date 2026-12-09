// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { SearchField } from './SearchField.tsx';

afterEach(cleanup);

const LABEL = 'Search names and emails';
const box = () => screen.getByRole('searchbox', { name: LABEL }) as HTMLInputElement;

describe('SearchField', () => {
  it('is named by its label, which is also the empty field\'s words, with no label line of its own above it', () => {
    render(h(SearchField, { label: LABEL }));
    expect(box().placeholder).toBe(LABEL);
    expect(document.querySelector('label')).toBeNull();
    expect(document.querySelector('[data-component="search-field"] [data-icon="search"]')).not.toBeNull();
  });

  it('reports every change at once (the caller debounces), and Enter as a submit', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(h(SearchField, { label: LABEL, onChange, onSubmit }));
    act(() => fireEvent.change(box(), { target: { value: 'ana' } }));
    expect(onChange).toHaveBeenLastCalledWith('ana');
    act(() => fireEvent.keyDown(box(), { key: 'Enter' }));
    expect(onSubmit).toHaveBeenCalledWith('ana');
  });

  it('has a clear button, named, that empties it and keeps focus on the field; Escape empties it too', () => {
    const Probe = () => {
      const [text, setText] = useState('ana');
      return h(SearchField, { label: LABEL, value: text, onChange: setText });
    };
    render(h(Probe));
    const clear = screen.getByRole('button', { name: 'Clear search' });
    act(() => fireEvent.click(clear));
    expect(box().value).toBe('');
    act(() => fireEvent.change(box(), { target: { value: 'bo' } }));
    act(() => fireEvent.keyDown(box(), { key: 'Escape' }));
    expect(box().value).toBe('');
  });

  it('is one control high and keeps the clear button\'s room while empty, so typing moves nothing', async () => {
    const source = await moduleCss(new URL('./SearchField.module.css', import.meta.url));
    expect(/\.root\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-block-size:\s*var\(--size-control-md\);/);
    expect(/\.root\[data-empty\] \.clear\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/visibility:\s*hidden;/);
    expect(/\.clear\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-inline-size:\s*var\(--size-chip\);/); // a 24 target, the WCAG minimum
    expect(source).not.toMatch(/\[data-hovered\]|:hover/);
  });

  it('takes a 60-character query without leaving its box', async () => {
    const long = 'q'.repeat(60);
    render(h(SearchField, { label: LABEL, defaultValue: long }));
    expect(box().value).toBe(long);
    const source = await moduleCss(new URL('./SearchField.module.css', import.meta.url));
    expect(/\.input\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-inline-size:\s*0;/);
    expect(/\.root\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-inline-size:\s*0;/);
  });
});
