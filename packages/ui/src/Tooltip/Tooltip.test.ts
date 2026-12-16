// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { TOOLTIP_OFFSET, Tooltip } from './Tooltip.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const tip = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-component="tooltip"]');

const iconButton = () => h(Tooltip, { content: 'Edit goal', children: h(Button, { 'aria-label': 'Edit goal', children: 'E' }) });

// React Aria opens a tooltip on keyboard focus only after a key press, as a person arrives by Tab
function focusByKeyboard(el: HTMLElement): void {
  act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
  act(() => el.focus());
}

describe('Tooltip', () => {
  // first: React Aria warms every tooltip up once one has been shown, and then opens the next with no delay
  it('opens after a pointer rests on the trigger for the delay, and closes when it leaves', () => {
    render(iconButton());
    const button = screen.getByRole('button', { name: 'Edit goal' });
    // a pointer move tells React Aria the person is using a pointer now (an earlier test left it on the keyboard)
    act(() => void fireEvent.pointerMove(document.body, { pointerType: 'mouse' }));
    act(() => void fireEvent.pointerEnter(button, { pointerType: 'mouse' }));
    expect(tip()).toBeNull();
    act(() => vi.advanceTimersByTime(600));
    expect(tip()?.textContent).toBe('Edit goal');
    act(() => void fireEvent.pointerLeave(button, { pointerType: 'mouse' }));
    act(() => vi.advanceTimersByTime(300));
    expect(tip()).toBeNull();
  });

  it('is closed until the trigger is hovered or focused', () => {
    render(iconButton());
    expect(tip()).toBeNull();
  });

  it('opens on keyboard focus at once, is the trigger\'s description, and closes on blur', () => {
    render(iconButton());
    const button = screen.getByRole('button', { name: 'Edit goal' });
    focusByKeyboard(button);
    expect(screen.getByRole('tooltip').textContent).toBe('Edit goal');
    expect(button.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
    act(() => button.blur());
    act(() => vi.advanceTimersByTime(300));
    expect(tip()).toBeNull();
  });

  it('closes on Escape', () => {
    render(iconButton());
    focusByKeyboard(screen.getByRole('button', { name: 'Edit goal' }));
    expect(tip()).not.toBeNull();
    act(() => void fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    act(() => vi.advanceTimersByTime(300));
    expect(tip()).toBeNull();
  });

  it('makes a plain truncated text a tab stop when `focusable`, so a keyboard reaches the full text', () => {
    render(h(Tooltip, { content: 'Reach 500 sign-ups by the end of the second quarter', focusable: true, children: h('span', null, 'Reach 500 sign…') }));
    const text = screen.getByText('Reach 500 sign…');
    expect(text.tabIndex).toBe(0);
    focusByKeyboard(text);
    expect(screen.getByRole('tooltip').textContent).toBe('Reach 500 sign-ups by the end of the second quarter');
  });

  it('opens above by default, stacks at --z-popover rather than React Aria\'s inline 100000, and moves by transform and opacity only', async () => {
    render(iconButton());
    focusByKeyboard(screen.getByRole('button', { name: 'Edit goal' }));
    expect(tip()?.dataset['component']).toBe('tooltip');
    const css = await moduleCss(new URL('./Tooltip.module.css', import.meta.url));
    expect(tip()?.style.zIndex).toBe('var(--z-popover)');
    expect(css.match(/transition-property:\s*([^;]+);/g)?.every((d) => /:\s*(opacity|transform)(, (opacity|transform))?;/.test(d))).toBe(true);
    expect(declarations(css, '.root[data-exiting]').join()).toContain('var(--motion-ease-exit)');
  });

  it('fades in whenever it is drawn, the next one of a warm pointer included: motion.css\'s arrive fade, not React Aria\'s entering state, which a warm tooltip skips', async () => {
    render(iconButton());
    focusByKeyboard(screen.getByRole('button', { name: 'Edit goal' }));
    expect(tip()?.dataset['motion']).toBe('arrive');
    const css = await moduleCss(new URL('./Tooltip.module.css', import.meta.url));
    expect(css).not.toContain('data-entering');
  });

  it('opens beside its trigger for `end` and `start` (the sidebar rail\'s squares), with a wider gap that clears the pill\'s edge by the standard 8', () => {
    render(h(Tooltip, { content: 'Calibration', placement: 'end', children: h(Button, { 'aria-label': 'Calibration', children: 'C' }) }));
    focusByKeyboard(screen.getByRole('button', { name: 'Calibration' }));
    expect(tip()?.dataset['placement']).toBe('right');
    expect(TOOLTIP_OFFSET).toEqual({ vertical: 8, beside: 16 }); // --space-2 above or below; beside, the pill's 8 of padding plus --space-2
  });
});
