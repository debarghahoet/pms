// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Toolbar } from './Toolbar.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A phone: `(width < 600px)` matches. */
const phone = (matches: boolean): void => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matches && query.includes('600px'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
};

describe('Toolbar', () => {
  it('is a named group with a start slot and an end slot, in reading order', () => {
    render(h(Toolbar, { 'aria-label': 'Goal filters', start: h('input', { 'aria-label': 'Search goals' }), end: h('button', null, 'New goal') }));
    const bar = screen.getByRole('group', { name: 'Goal filters' });
    expect(bar.getAttribute('data-component')).toBe('toolbar');
    expect([...bar.children].map((slot) => slot.getAttribute('data-slot'))).toEqual(['start', 'end']);
    expect(bar.children[0]?.contains(screen.getByRole('textbox'))).toBe(true);
    expect(bar.children[1]?.contains(screen.getByRole('button'))).toBe(true);
  });

  it('takes children as start-slot content, after `start`, and renders no empty slot', () => {
    render(h(Toolbar, { 'aria-label': 'Review filters', start: h('span', null, 'A') }, h('span', null, 'B')));
    const bar = screen.getByRole('group');
    expect(bar.children).toHaveLength(1);
    expect(bar.children[0]?.textContent).toBe('AB');
    cleanup();
    render(h(Toolbar, { 'aria-label': 'Actions only', end: h('button', null, 'Add person') }));
    expect([...screen.getByRole('group').children].map((slot) => slot.getAttribute('data-slot'))).toEqual(['end']);
  });

  it('leaves the arrow keys to the controls inside it, so a search field keeps its caret keys', () => {
    render(h(Toolbar, { 'aria-label': 'Goal filters', start: [h('input', { key: 'q', 'aria-label': 'Search goals' }), h('button', { key: 'b' }, 'Clear')] }));
    const input = screen.getByRole('textbox');
    act(() => input.focus());
    const unhandled = fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(unhandled).toBe(true); // not prevented
    expect(document.activeElement).toBe(input);
  });

  it('wraps with fixed gaps: 8 between controls, 16 between the slots', async () => {
    const css = await moduleCss(new URL('./Toolbar.module.css', import.meta.url));
    const [root] = declarations(css, '.root');
    const [slot] = declarations(css, '.slot');
    expect(root).toMatch(/flex-wrap:\s*wrap/);
    expect(root).toMatch(/gap:\s*var\(--space-4\)/);
    expect(slot).toMatch(/flex-wrap:\s*wrap/);
    expect(slot).toMatch(/gap:\s*var\(--space-2\)/);
  });

  it('from 600 px draws the end slot as it is, with no Filters button', () => {
    phone(false);
    render(h(Toolbar, { 'aria-label': 'Goal filters', start: h('span', null, 'Mine'), end: h('input', { 'aria-label': 'Search goals' }) }));
    expect(screen.queryByRole('button', { name: /Filters/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Search goals' })).toBeTruthy();
  });

  it('below 600 px collapses the end slot behind one Filters button that opens the filters, so the toolbar is one row', () => {
    phone(true);
    render(h(Toolbar, { 'aria-label': 'Goal filters', start: h('span', null, 'Mine'), end: h('input', { 'aria-label': 'Search goals' }) }));
    const bar = screen.getByRole('group', { name: 'Goal filters' });
    expect([...bar.children].map((slot) => slot.getAttribute('data-slot'))).toEqual(['start', 'end']); // one row: the view switch and one button
    const button = screen.getByRole('button', { name: 'Filters' });
    expect(bar.children[1]?.contains(button)).toBe(true);
    expect(screen.queryByRole('textbox')).toBeNull(); // the filters are not drawn until it is pressed
    fireEvent.click(button);
    const filters = screen.getByRole('dialog', { name: 'Filters' });
    expect(filters.contains(screen.getByRole('textbox', { name: 'Search goals' }))).toBe(true);
  });

  it('says how many filters are set on the phone\'s button, and takes its words from the caller', () => {
    phone(true);
    render(h(Toolbar, { 'aria-label': 'Goal filters', end: h('input', { 'aria-label': 'Search goals' }), filtersSet: 2 }));
    expect(screen.getByRole('button', { name: 'Filters · 2' })).toBeTruthy();
    cleanup();
    render(h(Toolbar, { 'aria-label': 'Goal filters', end: h('input', { 'aria-label': 'Search goals' }), filtersLabel: 'Filtern', filtersSet: 0 }));
    expect(screen.getByRole('button', { name: 'Filtern' })).toBeTruthy();
  });

  it('is one row on a phone: no wrapping, in the styles', async () => {
    const css = await moduleCss(new URL('./Toolbar.module.css', import.meta.url));
    expect(css).toMatch(/@media \(width < 600px\)\s*{\s*\.root\s*{[^}]*flex-wrap:\s*nowrap/);
  });
});
