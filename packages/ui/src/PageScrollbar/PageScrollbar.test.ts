// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THUMB_LINGER_MS } from '../ScrollArea/ScrollArea.tsx';
import { PageScrollbar } from './PageScrollbar.tsx';

afterEach(cleanup);

/** happy-dom lays nothing out: give the document the sizes a browser would measure, and a scroll position. */
function page(client: number, scroll: number, position = 0): void {
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: client });
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: scroll });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: position, writable: true });
}
const scrollTo = (position: number): void => {
  (window as { scrollY: number }).scrollY = position;
  act(() => void fireEvent.scroll(window));
};
const track = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-component="page-scrollbar"]');
const thumb = (): HTMLElement | null => track()?.querySelector<HTMLElement>('div') ?? null;

async function readCss(url: URL): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  return (await fs.readFile(`${root}${decodeURIComponent(url.pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('PageScrollbar', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('draws nothing when the page fits the window', () => {
    page(800, 800);
    render(h(PageScrollbar));
    expect(track()).toBeNull();
  });

  it('is hidden from assistive technology and has no tab stop, with a thumb sized to the page and placed by the scroll', () => {
    page(800, 1600);
    render(h(PageScrollbar));
    expect(track()?.getAttribute('aria-hidden')).toBe('true');
    expect(track()?.querySelector('[tabindex], a, button')).toBeNull();
    expect(thumb()?.style.blockSize).toBe('400px');
    expect(thumb()?.style.transform).toBe('translateY(0px)');
    scrollTo(400);
    expect(thumb()?.style.transform).toBe('translateY(200px)');
  });

  it('shows only while the page scrolls, goes after the lingering time, and never shows on hover', () => {
    page(800, 1600);
    const { container } = render(h(PageScrollbar));
    expect(thumb()?.hasAttribute('data-visible')).toBe(false); // at rest
    fireEvent.pointerEnter(container);
    fireEvent.mouseOver(document.body);
    fireEvent.pointerEnter(track()!);
    expect(thumb()?.hasAttribute('data-visible')).toBe(false); // hovering shows nothing
    scrollTo(100);
    expect(thumb()?.hasAttribute('data-visible')).toBe(true);
    act(() => void vi.advanceTimersByTime(THUMB_LINGER_MS - 1));
    expect(thumb()?.hasAttribute('data-visible')).toBe(true);
    scrollTo(200); // a new scroll restarts the wait
    act(() => void vi.advanceTimersByTime(THUMB_LINGER_MS - 1));
    expect(thumb()?.hasAttribute('data-visible')).toBe(true);
    act(() => void vi.advanceTimersByTime(1));
    expect(thumb()?.hasAttribute('data-visible')).toBe(false);
    scrollTo(300);
    act(() => void vi.advanceTimersByTime(1500));
    expect(thumb()?.hasAttribute('data-visible')).toBe(false); // gone well inside 1.5 s
  });

  it('takes no layout space and moves nothing when it shows: it is fixed, and only its own opacity changes', async () => {
    page(800, 1600);
    render(h(PageScrollbar));
    const strip = (html: string): string => html.replace(/ data-visible="true"/g, '').replace(/ style="[^"]*"/g, '');
    const before = strip(document.body.innerHTML);
    scrollTo(100);
    expect(thumb()?.hasAttribute('data-visible')).toBe(true);
    expect(strip(document.body.innerHTML)).toBe(before); // the markup is the same: showing sets one attribute on the thumb
    const css = await readCss(new URL('./PageScrollbar.module.css', import.meta.url));
    const trackRule = /\.track\s*{([^}]*)}/.exec(css)?.[1] ?? '';
    expect(trackRule).toMatch(/position:\s*fixed;/);
    expect(trackRule).toMatch(/inset-inline-end:\s*var\(--space-1\);\s*inline-size:\s*var\(--space-1\);/);
    expect(css).not.toMatch(/:hover|\[data-hovered\]|background|transition|animation|margin|padding/);
  });

  it("draws its thumb with the ScrollArea's own thumb rules: fully rounded, ink at a fifth, fading by opacity", async () => {
    page(800, 1600);
    render(h(PageScrollbar));
    const area = await readCss(new URL('../ScrollArea/ScrollArea.module.css', import.meta.url));
    expect(/\.thumb\s*{([^}]*)}/.exec(area)?.[1]).toMatch(/border-radius:\s*var\(--radius-full\);\s*background-color:\s*var\(--color-text\);\s*opacity:\s*0;/);
    expect(/\.thumb\[data-visible\]\s*{([^}]*)}/.exec(area)?.[1]).toMatch(/opacity:\s*0\.2;/);
    expect(thumb()?.className.split(' ')).toHaveLength(2); // the ScrollArea's thumb class and this part's own (the track's full width, 4)
  });

  it('scrolls the window when its thumb is dragged', () => {
    page(800, 1600, 0);
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;
    render(h(PageScrollbar));
    const node = thumb()!;
    node.setPointerCapture = vi.fn();
    fireEvent.pointerDown(node, { clientY: 100, pointerId: 1 });
    expect(thumb()?.hasAttribute('data-visible')).toBe(true); // dragged, so shown without a scroll
    fireEvent.pointerMove(node, { clientY: 150, pointerId: 1 });
    expect(scrollToSpy).toHaveBeenCalledWith(0, 100); // 50 px of thumb travel is 100 px of page: (1600 - 800) / (800 - 400)
    fireEvent.pointerUp(node, { pointerId: 1 });
    expect(thumb()?.hasAttribute('data-visible')).toBe(false);
  });

  it('measures again when the window changes size, and goes when the page comes to fit', () => {
    page(800, 1600);
    render(h(PageScrollbar));
    expect(track()).not.toBeNull();
    page(800, 800);
    act(() => void fireEvent(window, new Event('resize')));
    expect(track()).toBeNull();
  });
});
