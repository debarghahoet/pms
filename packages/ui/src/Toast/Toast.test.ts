// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, unmountAnnouncer } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { TOAST_ACTION_DURATION_MS, TOAST_DURATION_MS, TOAST_LIMIT, ToastRegion, toast } from './Toast.tsx';

beforeEach(() => {
  vi.useFakeTimers();
  mountAnnouncer();
});
afterEach(() => {
  act(() => toast.clear());
  cleanup();
  unmountAnnouncer();
  vi.useRealTimers();
});

const toasts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-component="toast"]')];
const titles = (): string[] => toasts().map((el) => el.querySelector('[slot="title"]')?.textContent ?? '');
const spoken = (): string => document.querySelector('[data-component="live-announcer"] [aria-live="polite"]')?.textContent ?? '';

describe('Toast', () => {
  it('renders nothing until a toast is shown, then a named notifications landmark', () => {
    render(h(ToastRegion));
    expect(document.querySelector('[data-component="toast-region"]')).toBeNull();
    act(() => void toast.success('Goal saved'));
    expect(screen.getByRole('region', { name: 'Notifications' })).toBeTruthy();
    expect(titles()).toEqual(['Goal saved']);
  });

  it('shows success, info and error, each with its tone and a shape beside the words', () => {
    render(h(ToastRegion, { label: 'Updates' }));
    act(() => {
      toast.success('Goal saved');
      toast.info('Review opens on Monday', { description: 'You will be told when it does.' });
      toast.error('Could not save');
    });
    expect(screen.getByRole('region', { name: 'Updates' })).toBeTruthy();
    // the newest is first, nearest the top edge
    expect(toasts().map((el) => el.dataset['tone'])).toEqual(['error', 'info', 'success']);
    expect(toasts().map((el) => el.querySelector('[data-component="icon"]')?.getAttribute('data-icon'))).toEqual(['error', 'info', 'check-circle']);
    expect(toasts()[1]?.textContent).toContain('You will be told when it does.');
  });

  it('says it once, politely, through the kit\'s live region', () => {
    render(h(ToastRegion));
    act(() => void toast.success('Goal saved', { description: 'Everyone can see it.' }));
    act(() => vi.advanceTimersByTime(200));
    expect(spoken()).toContain('Goal saved. Everyone can see it.');
    expect(document.querySelector('[data-component="toast-region"] [aria-live]')).toBeNull();
  });

  it('shows at most three and brings an older one back when a newer one leaves', () => {
    render(h(ToastRegion));
    act(() => {
      toast.info('One');
      toast.info('Two');
      toast.info('Three');
      toast.info('Four');
    });
    expect(TOAST_LIMIT).toBe(3);
    expect(toasts()).toHaveLength(3);
    expect(titles()).toEqual(['Four', 'Three', 'Two']);
    act(() => toast.dismiss(toasts()[0]?.dataset['key'] ?? ''));
    act(() => vi.advanceTimersByTime(300));
    expect(titles()).toEqual(['Three', 'Two', 'One']);
  });

  it('leaves by itself after about five seconds', () => {
    render(h(ToastRegion));
    act(() => void toast.success('Goal saved'));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 100));
    expect(toasts()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(300));
    expect(toasts()).toHaveLength(0);
  });

  it('waits while the pointer is on it, and while focus is inside it', () => {
    render(h(ToastRegion));
    act(() => void toast.success('Goal saved'));
    const region = document.querySelector<HTMLElement>('[data-component="toast-region"]');
    if (!region) throw new Error('no region');
    act(() => fireEvent.pointerEnter(region, { pointerType: 'mouse' }));
    act(() => fireEvent.mouseEnter(region));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 3));
    expect(toasts()).toHaveLength(1);
    act(() => fireEvent.pointerLeave(region, { pointerType: 'mouse' }));
    act(() => fireEvent.mouseLeave(region));
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 300));
    expect(toasts()).toHaveLength(0);
  });

  it('waits while focus is inside the region, and goes on when focus leaves', () => {
    render(h(ToastRegion));
    act(() => void toast.success('Goal saved'));
    const close = screen.getByRole('button', { name: 'Close' });
    act(() => close.focus());
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS * 3));
    expect(toasts()).toHaveLength(1);
    act(() => close.blur());
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 300));
    expect(toasts()).toHaveLength(0);
  });

  it('names its icon-only close button in a tooltip as well, with the same words', () => {
    render(h(ToastRegion));
    act(() => void toast.info('Goal archived'));
    act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
    act(() => screen.getByRole('button', { name: 'Close' }).focus());
    expect(document.querySelector('[data-component="tooltip"]')?.textContent).toBe('Close');
  });

  it('closes on its close button, and by key', () => {
    render(h(ToastRegion));
    let key = '';
    act(() => {
      key = toast.info('Kept for later');
    });
    act(() => void toast.error('Could not save'));
    act(() => fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0] as HTMLElement));
    act(() => vi.advanceTimersByTime(300));
    expect(titles()).toEqual(['Kept for later']);
    act(() => toast.dismiss(key));
    act(() => vi.advanceTimersByTime(300));
    expect(toasts()).toHaveLength(0);
  });

  it('marks a leaving toast so it can fade, and removes it after the exit', () => {
    document.documentElement.style.setProperty('--motion-fast', '120ms');
    render(h(ToastRegion));
    let key = '';
    act(() => {
      key = toast.info('Going');
    });
    act(() => toast.dismiss(key));
    expect(toasts()[0]?.getAttribute('data-exiting')).toBe('true');
    act(() => vi.advanceTimersByTime(130));
    expect(toasts()).toHaveLength(0);
    document.documentElement.style.removeProperty('--motion-fast');
  });

  it('is placed at the bottom end, above the docks, on wide screens and at the top on narrow ones, by transform and opacity only', async () => {
    const css = await moduleCss(new URL('./Toast.module.css', import.meta.url));
    expect(declarations(css, '.region').join()).toContain('position: fixed');
    expect(declarations(css, '.region').join()).toContain('inset-block-start: var(--space-3)');
    // from 600 px: above the notice bar and a form's action bar, never over a page header's actions or a panel's header
    expect(css).toContain('inset-block: auto calc(var(--dock-size, 0px) + var(--dock-offset, 0px) + var(--space-3))');
    expect(css).not.toContain('--layout-header-height');
    expect(css.match(/transition-property:\s*([^;]+);/g)?.every((d) => /:\s*(opacity|transform)(, (opacity|transform))?;/.test(d))).toBe(true);
    expect(css.match(/transition-duration:\s*([^;]+);/g)?.every((d) => d.includes('var(--motion-'))).toBe(true);
  });
});

describe('Toast with an action', () => {
  it('names the button after what it does when it is given a name, and still shows the word', () => {
    render(h(ToastRegion));
    act(() => void toast.success('Moved', { action: { label: 'Undo', name: 'Undo moving A under B', onAction: vi.fn() } }));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole('button', { name: 'Undo moving A under B' }).textContent).toBe('Undo');
  });

  it('shows one button that runs it and closes the toast, says it, and stays longer', () => {
    const onAction = vi.fn();
    render(h(ToastRegion));
    act(() => void toast.success('Moved', { action: { label: 'Undo', onAction } }));
    act(() => vi.advanceTimersByTime(200));
    expect(spoken()).toContain('Moved. Undo');
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(titles()).toEqual(['Moved']); // longer than a plain toast
    expect(TOAST_ACTION_DURATION_MS).toBeGreaterThan(TOAST_DURATION_MS);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    act(() => vi.advanceTimersByTime(500));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(toasts()).toHaveLength(0);
  });
});
