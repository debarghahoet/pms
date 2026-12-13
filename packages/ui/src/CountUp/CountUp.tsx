import { type ReactElement, useLayoutEffect, useMemo, useRef } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import { prefersReducedMotion } from '../media.ts';
import styles from './CountUp.module.css';

export interface CountUpProps {
  /** The figure to show. Assistive tech gets this, formatted, from the first render. */
  value: number;
  /** Intl options for the figure. Whole numbers by default; pass `{ maximumFractionDigits: 1 }` or `{ style: 'percent' }` for others. */
  format?: Intl.NumberFormatOptions;
  /** The number the first count starts from. 0 by default. */
  from?: number;
  /** How long a count takes, in ms. By default two `--motion-slow` steps, read from the token, so it is 0 (the value at once) under reduced motion. */
  duration?: number;
  /** The BCP 47 tag the figure is formatted in. en-IN by default (12,34,567). */
  locale?: string;
  className?: string;
}

/** A count takes this many `--motion-slow` steps (motion.css: every duration is a multiple of a motion token). */
export const COUNT_UP_STEPS = 2;
const COUNT_UP_TOKEN = '--motion-slow';

/** A motion token's duration in ms, read from the root. NaN where the token is not there (no stylesheet), which is read as no count. */
export function motionToken(name: string): number {
  if (typeof document === 'undefined') return Number.NaN;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return Number.NaN;
  return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : Number.NaN;
}
const WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

/**
 * The pages whose figures have counted: a figure counts up once, on its first data (Motion), so a later visit to a page shows its
 * figures at once, and so does a later change of a figure on show. A page is marked once its first figures have all begun, so
 * every figure of the first visit counts together.
 */
const counted = new Set<string>();
const pageOf = (): string => (typeof window === 'undefined' ? '' : window.location.pathname);
/** Forgets which pages have counted (a test starts from a clean visit). */
export function forgetCounted(): void {
  counted.clear();
}

// ease-out cubic: quick at first, settling on the value
const settle = (t: number): number => 1 - (1 - t) ** 3;

/**
 * A figure that counts up once, on its first data (later changes and later visits show it at once). Its box is fixed: the final figure, in
 * tabular numerals, sizes an invisible copy, and the counting figure is drawn over it without taking
 * room, so nothing around it moves. Frames write the text node directly, not through React state, so a
 * count re-renders nothing. A figure that would shrink to fewer characters (1,000 to 5) is shown at once, because the
 * counting copy would otherwise overflow the box of the shorter final one. The words a screen reader gets are the final figure, from the start.
 */
export function CountUp({ value, format = WHOLE, from = 0, duration, locale = 'en-IN', className }: CountUpProps): ReactElement {
  const key = JSON.stringify(format);
  // `key` is the format's identity: a caller's fresh object on every render does not restart the count
  const formatter = useMemo(() => new Intl.NumberFormat(locale, JSON.parse(key) as Intl.NumberFormatOptions), [locale, key]);
  const text = useRef<HTMLSpanElement>(null);
  const shown = useRef<number | null>(null);

  useLayoutEffect(() => {
    const node = text.current;
    if (!node) return undefined;
    // a later change of the figure, and a later visit to the page, show the figure at once
    const again = shown.current !== null || counted.has(pageOf());
    const start = again ? value : from;
    const ms = duration ?? COUNT_UP_STEPS * motionToken(COUNT_UP_TOKEN);
    const draw = (n: number): void => {
      shown.current = n;
      node.textContent = formatter.format(n);
    };
    // a start wider than the final figure would paint outside the box (the box is the final figure's), so that one is shown at once
    const outgrows = Number.isFinite(start) && formatter.format(start).length > formatter.format(value).length;
    if (start === value || outgrows || !(ms > 0) || !Number.isFinite(value) || !Number.isFinite(start) || prefersReducedMotion()) {
      draw(value);
      return undefined;
    }
    draw(start);
    const page = pageOf();
    const mark = setTimeout(() => counted.add(page), 0);
    let frame = 0;
    let began: number | undefined;
    const step = (now: number): void => {
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      draw(t >= 1 ? value : start + (value - start) * settle(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      clearTimeout(mark);
      cancelAnimationFrame(frame);
    };
  }, [value, from, duration, formatter]);

  const final = formatter.format(value);
  return (
    <span className={cx(styles.root, className)} data-component="count-up">
      <VisuallyHidden elementType="span">{final}</VisuallyHidden>
      <span className={styles.size} aria-hidden="true">{final}</span>
      <span className={styles.live} aria-hidden="true" ref={text} />
    </span>
  );
}
