// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THUMB_MIN, edgesOf, fadesOver, thumbOf } from './geometry.ts';
import { ScrollArea, THUMB_LINGER_MS } from './ScrollArea.tsx';

afterEach(cleanup);

describe('thumbOf', () => {
  it('sizes the thumb by the share of the content in view, and keeps it grabbable', () => {
    expect(thumbOf(200, 400, 0)?.size).toBe(100);
    expect(thumbOf(200, 20_000, 0)?.size).toBe(THUMB_MIN);
  });

  it('places it along the track by how far the content is scrolled, from one end to the other', () => {
    expect(thumbOf(200, 400, 0)?.offset).toBe(0);
    expect(thumbOf(200, 400, 100)?.offset).toBe(50);
    expect(thumbOf(200, 400, 200)?.offset).toBe(100);
    expect(thumbOf(200, 400, 9999)?.offset).toBe(100); // past the end stays on the track
  });

  it('says how much content one px of thumb travel moves, for dragging', () => {
    expect(thumbOf(200, 400, 0)?.ratio).toBe(2);
  });

  it('has no thumb when the content fits', () => {
    expect(thumbOf(200, 200, 0)).toBeNull();
    expect(thumbOf(200, 200.5, 0)).toBeNull();
    expect(thumbOf(0, 400, 0)).toBeNull();
  });
});

describe('edgesOf', () => {
  it('shows a fade only at an edge with more content past it', () => {
    expect(edgesOf(200, 400, 0)).toEqual({ start: false, end: true });
    expect(edgesOf(200, 400, 100)).toEqual({ start: true, end: true });
    expect(edgesOf(200, 400, 200)).toEqual({ start: true, end: false });
    expect(edgesOf(200, 200, 0)).toEqual({ start: false, end: false });
  });
});

describe('fadesOver', () => {
  it('names the edges whose 16 px fade lies over the item that has focus', () => {
    const view = { start: 100, end: 374 };
    expect(fadesOver({ start: 100, end: 156 }, view, 16)).toEqual({ start: true, end: false }); // the first row at the top
    expect(fadesOver({ start: 318, end: 374 }, view, 16)).toEqual({ start: false, end: true }); // the last row at the foot, where the scroll ends
    expect(fadesOver({ start: 130, end: 186 }, view, 16)).toEqual({ start: false, end: false }); // scrolled clear of both
    expect(fadesOver({ start: 358, end: 414 }, view, 16)).toEqual({ start: false, end: true });
  });
});

/** happy-dom lays nothing out: give the viewport the sizes a browser would measure. */
function size(client: number, scroll: number): void {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => client });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scroll });
}

describe('ScrollArea', () => {
  it('draws no thumb and takes no tab stop when its content fits', () => {
    size(200, 200);
    const { container } = render(h(ScrollArea, { 'aria-label': 'Goals', children: h('p', null, 'short') }));
    expect(container.querySelector('[tabindex]')).toBeNull();
    expect(container.querySelector('[role="region"]')).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector('[data-component="scroll-area"]')?.hasAttribute('data-end')).toBe(false);
  });

  it('is a named, focusable region with a thumb sized to the content when it overflows, and its fades follow the position', () => {
    size(200, 400);
    const { container } = render(h(ScrollArea, { 'aria-label': 'Goals', children: h('p', null, 'long') }));
    const view = container.querySelector<HTMLElement>('[role="region"]');
    expect(view?.getAttribute('aria-label')).toBe('Goals');
    expect(view?.getAttribute('tabindex')).toBe('0');
    const root = container.querySelector('[data-component="scroll-area"]');
    expect(root?.hasAttribute('data-end')).toBe(true);
    expect(root?.hasAttribute('data-start')).toBe(false);
    const thumb = container.querySelector<HTMLElement>('[aria-hidden="true"] > div');
    expect(thumb?.style.blockSize).toBe('100px');
    expect(thumb?.style.transform).toBe('translateY(0px)');

    if (view === null) throw new Error('no region');
    Object.defineProperty(view, 'scrollTop', { configurable: true, value: 200, writable: true });
    act(() => void fireEvent.scroll(view));
    expect(root?.hasAttribute('data-start')).toBe(true);
    expect(root?.hasAttribute('data-end')).toBe(false);
    expect(container.querySelector<HTMLElement>('[aria-hidden="true"] > div')?.style.transform).toBe('translateY(100px)');
  });

  describe('the thumb', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('shows only while the content scrolls and goes 800 ms after the last scroll, never on hover', () => {
      size(200, 400);
      const { container } = render(h(ScrollArea, { 'aria-label': 'Goals', children: h('p', null, 'long') }));
      const view = container.querySelector<HTMLElement>('[role="region"]');
      const root = container.querySelector<HTMLElement>('[data-component="scroll-area"]');
      const thumb = (): HTMLElement | null => container.querySelector<HTMLElement>('[aria-hidden="true"] > div');
      if (view === null || root === null) throw new Error('no region');
      expect(THUMB_LINGER_MS).toBe(800);
      expect(thumb()?.hasAttribute('data-visible')).toBe(false); // at rest: only the edge fades say there is more
      fireEvent.pointerEnter(root);
      fireEvent.mouseOver(root);
      expect(thumb()?.hasAttribute('data-visible')).toBe(false); // hovering shows nothing
      act(() => void fireEvent.scroll(view));
      expect(thumb()?.hasAttribute('data-visible')).toBe(true);
      act(() => void vi.advanceTimersByTime(THUMB_LINGER_MS - 1));
      expect(thumb()?.hasAttribute('data-visible')).toBe(true);
      act(() => void fireEvent.scroll(view)); // a new scroll restarts the 800 ms
      act(() => void vi.advanceTimersByTime(THUMB_LINGER_MS - 1));
      expect(thumb()?.hasAttribute('data-visible')).toBe(true);
      act(() => void vi.advanceTimersByTime(1));
      expect(thumb()?.hasAttribute('data-visible')).toBe(false);
    });
  });

  it('is a 4 px thumb inset 4 px, with no track fill and no hover rule in its styles', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const source = (await fs.readFile(`${root}${decodeURIComponent(new URL('./ScrollArea.module.css', import.meta.url).pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/:hover|\[data-hovered\]/);
    expect(/\.root\[data-axis="y"\] > \.track\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/inset-inline-end:\s*var\(--space-1\);\s*inline-size:\s*var\(--space-1\);/);
    // the sideways bar is 4 high (its insets leave 8 down to 4 above the foot) and the thumb fills it, so it is never 0 high nor as tall as the content
    expect(/\.root\[data-axis="x"\] > \.track\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/inset-block:\s*calc\(100% - var\(--space-2\)\) var\(--space-1\);/);
    expect(/\.root\[data-axis="x"\] > \.track > \.thumb\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/block-size:\s*100%;/);
    // a track or thumb rule never reaches into a nested area of the other axis
    expect(source).not.toMatch(/\.root\[data-axis="[xy]"\] \.(track|thumb)/);
    expect(/\.thumb\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/border-radius:\s*var\(--radius-full\);/);
    expect(/\.thumb\[data-visible\]\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/opacity:\s*0\.2;/);
    expect(/\.track\s*{([^}]*)}/.exec(source)?.[1]).not.toMatch(/background/);
  });

  it('puts a fade out at once, not by a fade-out, when the item that has keyboard focus is under it, and keeps 16 of scroll padding', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const source = (await fs.readFile(`${root}${decodeURIComponent(new URL('./ScrollArea.module.css', import.meta.url).pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    const clear = /\.root\[data-clear-start\]::before,\s*\.root\[data-clear-end\]::after\s*{([^}]*)}/.exec(source)?.[1] ?? '';
    expect(clear).toMatch(/opacity:\s*0;/);
    expect(clear).toMatch(/transition-property:\s*none;/);
    expect(/\n\s*\.view\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/scroll-padding:\s*var\(--space-4\);/);
    expect(/\.root\[data-axis="y"\]::before,\s*\.root\[data-axis="y"\]::after\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-block-size:\s*var\(--space-4\);/);
  });
  it('lets the wheel reach the page (3.7a-1): the view chains its scroll, and only what floats over the page keeps it', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const source = (await fs.readFile(`${root}${decodeURIComponent(new URL('./ScrollArea.module.css', import.meta.url).pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/\n\s*\.view\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/overscroll-behavior:\s*auto;/);
    // the page behind a drawer, dialog or popover stays put
    for (const kind of ['drawer', 'dialog', 'popover']) {
      expect(source).toMatch(new RegExp(`:global\\(\\[data-component="${kind}"\\]\\) \\.view`));
    }
    expect(/:global\(\[data-component="popover"\]\) \.view\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/overscroll-behavior:\s*contain;/);
  });
});
