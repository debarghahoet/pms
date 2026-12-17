import { type CSSProperties, type FocusEvent, type PointerEvent, type ReactElement, type ReactNode, type Ref, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../cx.ts';
import '../motion.css';
import { type Edges, edgesOf, fadesOver, type Thumb, thumbOf } from './geometry.ts';
import styles from './ScrollArea.module.css';

export interface ScrollAreaProps {
  /** Names the region for assistive technology: its card's title ("Needs your attention"). It is focusable only while it overflows. */
  'aria-label': string;
  /** Which way it scrolls: `y` (default) down the page, or `x` for a wide table inside a narrow card. */
  axis?: 'x' | 'y';
  children: ReactNode;
  className?: string;
  /**
   * Take focus and a region role while overflowing (default). Turn it off where the content inside is itself keyboard-operable
   * and arrows through (a menu or list in a popover), so the box is no extra tab stop.
   */
  tabStop?: boolean;
  /** The scrolling box itself, for a caller that moves it (KpiStrip's next and previous arrows) or listens to its scroll. */
  viewRef?: Ref<HTMLDivElement>;
  /** The colour the edge fades blend into: the card surface (`canvas`, default) or the page (`subtle`), for a strip that sits on the page. */
  surface?: 'canvas' | 'subtle';
}

/** Whether an element has focus from the keyboard (:focus-visible); false where the selector isn't known. */
function keyboardFocus(element: HTMLElement): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** How long the thumb stays after scrolling stops, in ms: the kit's idea of "a moment". */
export const THUMB_LINGER_MS = 800;

interface Measure {
  thumb: Thumb | null;
  edges: Edges;
  /** The edges whose fade is over the item that has keyboard focus: put out while it has focus. */
  clear: Edges;
}
const NO_EDGES: Edges = { start: false, end: false };
const NONE: Measure = { thumb: null, edges: NO_EDGES, clear: NO_EDGES };

/** The row (li or tr) a control sits in inside `view`, or the control itself: what keyboard focus marks. */
function marked(view: HTMLElement, target: HTMLElement): HTMLElement {
  const row = target.closest('li, tr');
  return row !== null && view.contains(row) ? (row as HTMLElement) : target;
}

/**
 * A scrolling box with the platform's own scrolling underneath (wheel, touch, keyboard and assistive technology all work) and its
 * native bar hidden, so no bar ever takes width from the content. Over it floats a 4 px rounded thumb, inset 4 px from the edge, in
 * ink at a fifth of full, with no track. It shows only while the content scrolls (or the thumb is dragged) and fades 800 ms after the
 * last scroll (opacity only; no motion under reduced motion). It never shows on hover: there are no hover states. It is drawn with a
 * transform and is draggable. Soft fades at the start and end appear only where there is more content that way. The box takes focus (a visible ring) only when it really overflows; content that fits never
 * scrolls, draws no thumb and is no tab stop.
 */
export function ScrollArea({ 'aria-label': label, axis = 'y', children, className, tabStop = true, viewRef, surface = 'canvas' }: ScrollAreaProps): ReactElement {
  const view = useRef<HTMLDivElement | null>(null);
  const setView = useCallback(
    (node: HTMLDivElement | null): (() => void) | void => {
      view.current = node;
      if (typeof viewRef === 'function') {
        const cleanup = viewRef(node);
        return typeof cleanup === 'function' ? cleanup : () => viewRef(null);
      }
      if (viewRef) viewRef.current = node;
      return undefined;
    },
    [viewRef],
  );
  const [measure, setMeasure] = useState<Measure>(NONE);
  const [awake, setAwake] = useState(false);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const horizontal = axis === 'x';

  const read = useCallback((): void => {
    const node = view.current;
    if (node === null) return;
    const client = horizontal ? node.clientWidth : node.clientHeight;
    const scroll = horizontal ? node.scrollWidth : node.scrollHeight;
    const position = horizontal ? node.scrollLeft : node.scrollTop;
    const thumb = thumbOf(client, scroll, position);
    const edges = edgesOf(client, scroll, position);
    // the fade is as deep as the scroll padding, so an item scrolled clear of it (the platform keeps scroll padding between it and the edge)
    // is not under it; an item that cannot be (the first or last, at the end of the scroll) has the fade put out while it has focus
    const active = document.activeElement;
    let clear = NO_EDGES;
    if (active instanceof HTMLElement && active !== node && node.contains(active) && keyboardFocus(active)) {
      const item = marked(node, active).getBoundingClientRect();
      const box = node.getBoundingClientRect();
      const fade = parseFloat(getComputedStyle(node).scrollPaddingTop) || 0;
      clear = horizontal ? fadesOver({ start: item.left, end: item.right }, { start: box.left, end: box.right }, fade) : fadesOver({ start: item.top, end: item.bottom }, { start: box.top, end: box.bottom }, fade);
    }
    setMeasure((was) =>
      was.thumb?.size === thumb?.size &&
      was.thumb?.offset === thumb?.offset &&
      was.edges.start === edges.start &&
      was.edges.end === edges.end &&
      was.clear.start === clear.start &&
      was.clear.end === clear.end
        ? was
        : { thumb, edges, clear },
    );
  }, [horizontal]);

  useLayoutEffect(() => {
    read();
    const node = view.current;
    if (node === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    for (const child of Array.from(node.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [read, children]);
  useEffect(() => () => void (timer.current !== null && clearTimeout(timer.current)), []);

  const onScroll = (): void => {
    read();
    setAwake(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAwake(false), THUMB_LINGER_MS);
  };

  // Keyboard focus brings the whole of what it marks into view: the row (li or tr) a control sits in, or the control. The platform
  // leaves a tab stop that is already partly in view where it is, its ring cut by this box's edge (ui-standards, States). The view's
  // scroll padding keeps it clear of the fades.
  const onFocus = (event: FocusEvent<HTMLDivElement>): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target === event.currentTarget || !keyboardFocus(target)) return;
    marked(event.currentTarget, target).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    read();
  };
  // when focus leaves the box the fades are the position's again
  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setMeasure((was) => (was.clear.start || was.clear.end ? { ...was, clear: NO_EDGES } : was));
  };

  const drag = useRef<{ from: number; scrolled: number; ratio: number } | null>(null);
  const onDown = (event: PointerEvent<HTMLDivElement>): void => {
    const node = view.current;
    if (node === null || measure.thumb === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { from: horizontal ? event.clientX : event.clientY, scrolled: horizontal ? node.scrollLeft : node.scrollTop, ratio: measure.thumb.ratio };
    setDragging(true);
  };
  const onMove = (event: PointerEvent<HTMLDivElement>): void => {
    const node = view.current;
    const start = drag.current;
    if (node === null || start === null) return;
    const moved = (horizontal ? event.clientX : event.clientY) - start.from;
    if (horizontal) node.scrollLeft = start.scrolled + moved * start.ratio;
    else node.scrollTop = start.scrolled + moved * start.ratio;
  };
  const onUp = (): void => {
    drag.current = null;
    setDragging(false);
  };

  const { thumb, edges } = measure;
  const overflowing = thumb !== null;
  const visible = overflowing && (awake || dragging);
  const thumbStyle: CSSProperties | undefined = thumb
    ? horizontal
      ? { inlineSize: thumb.size, transform: `translateX(${thumb.offset}px)` }
      : { blockSize: thumb.size, transform: `translateY(${thumb.offset}px)` }
    : undefined;

  return (
    <div
      className={cx(styles.root, className)}
      data-component="scroll-area"
      data-axis={axis}
      data-surface={surface === 'subtle' ? 'subtle' : undefined}
      data-start={edges.start || undefined}
      data-end={edges.end || undefined}
      data-clear-start={measure.clear.start || undefined}
      data-clear-end={measure.clear.end || undefined}
    >
      <div
        ref={setView}
        className={styles.view}
        onScroll={onScroll}
        onFocus={onFocus}
        onBlur={onBlur}
        {...(overflowing && tabStop ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
      >
        {children}
      </div>
      {overflowing ? (
        <div className={styles.track} aria-hidden="true">
          <div
            className={styles.thumb}
            data-visible={visible || undefined}
            data-dragging={dragging || undefined}
            style={thumbStyle}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </div>
      ) : null}
    </div>
  );
}
