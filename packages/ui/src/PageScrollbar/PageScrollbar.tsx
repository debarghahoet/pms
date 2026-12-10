import { type CSSProperties, type PointerEvent, type ReactElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../cx.ts';
import '../motion.css';
import { type Thumb, thumbOf } from '../ScrollArea/geometry.ts';
import { THUMB_LINGER_MS } from '../ScrollArea/ScrollArea.tsx';
import scroll from '../ScrollArea/ScrollArea.module.css';
import styles from './PageScrollbar.module.css';

/**
 * The page's own scrollbar: the ScrollArea's thumb, for the document. The document stays the page's scroller (so scroll restoration,
 * keyboard scrolling, find in page and anchors all keep working) and its native bar is hidden by the app's base layer
 * (`scrollbar-width: none` on the root, as the ScrollArea hides its own), so no bar reserves a gutter or takes width. This draws
 * the thumb over the window's end edge: 4 px wide, inset 4 px, ink at a fifth of full, no track. It uses the ScrollArea's thumb styles and its
 * lingering time, and behaves as it does: it shows only while the page scrolls (or the thumb is dragged), goes by opacity alone
 * `THUMB_LINGER_MS` after the last scroll, never shows on hover and is hidden from assistive technology. It is fixed, so it takes no
 * layout space and nothing moves when it shows. Mounted once, by AppShell, so every page has it, signed in or out.
 */
export function PageScrollbar(): ReactElement | null {
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [awake, setAwake] = useState(false);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const read = useCallback((): void => {
    const root = document.documentElement;
    const next = thumbOf(root.clientHeight, root.scrollHeight, window.scrollY);
    setThumb((was) => (was?.size === next?.size && was?.offset === next?.offset ? was : next));
  }, []);

  useLayoutEffect(() => {
    read();
    window.addEventListener('resize', read);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    observer?.observe(document.documentElement);
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('resize', read);
      observer?.disconnect();
    };
  }, [read]);

  useEffect(() => {
    const onScroll = (): void => {
      read();
      setAwake(true);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => setAwake(false), THUMB_LINGER_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [read]);

  const drag = useRef<{ from: number; scrolled: number; ratio: number } | null>(null);
  const onDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (thumb === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { from: event.clientY, scrolled: window.scrollY, ratio: thumb.ratio };
    setDragging(true);
  };
  const onMove = (event: PointerEvent<HTMLDivElement>): void => {
    const start = drag.current;
    if (start === null) return;
    window.scrollTo(0, start.scrolled + (event.clientY - start.from) * start.ratio);
  };
  const onUp = (): void => {
    drag.current = null;
    setDragging(false);
  };

  if (thumb === null) return null;
  const visible = awake || dragging;
  const thumbStyle: CSSProperties = { blockSize: thumb.size, transform: `translateY(${thumb.offset}px)` };
  return (
    <div className={styles.track} data-component="page-scrollbar" aria-hidden="true">
      <div
        className={cx(scroll.thumb, styles.thumb)}
        data-visible={visible || undefined}
        data-dragging={dragging || undefined}
        style={thumbStyle}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
    </div>
  );
}
