// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Toolbar } from './Toolbar.tsx';

afterEach(cleanup);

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
});
