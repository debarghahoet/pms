import { type CSSProperties, type ReactElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../Button/Button.tsx';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import '../motion.css';
import styles from './Tour.module.css';

/** One stop of a tour: an element on the page, and a few plain words about it. */
export interface TourStep {
  /** Stable within the tour; the host keys on it. */
  id: string;
  /**
   * A CSS selector for the element to point at, or several in order of preference. For the first `preferMs` the first
   * selector alone is looked for (a page that is still arriving has not drawn its landmark yet); after that the first
   * that matches an element on screen wins, which is how a link in the navigation gives way to the "Menu" button that
   * holds it on a narrow screen, or a landmark that a page does not have gives way to one it does.
   */
  target: string | readonly string[];
  /** A short name for what this is. */
  title: string;
  /** One or two sentences. */
  body: string;
}

/** Finished: the person pressed Done. Dismissed: they skipped, pressed Escape, or no step could be shown. */
export type TourOutcome = 'finished' | 'dismissed';

export interface TourLabels {
  region: string;
  back: string;
  next: string;
  done: string;
  skip: string;
  step: (n: number, of: number) => string;
}

export const TOUR_LABELS: TourLabels = {
  region: 'Guided tour',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  skip: 'Skip tour',
  step: (n, of) => `Step ${n} of ${of}`,
};

export interface TourProps {
  steps: readonly TourStep[];
  isOpen: boolean;
  /** The step to show, controlled. The tour calls `onIndexChange` for Back, Next, and for a step it has to skip. */
  index: number;
  onIndexChange: (index: number) => void;
  /** The tour has ended, by whichever way. The owner unmounts it or sets `isOpen` false. */
  onClose: (outcome: TourOutcome) => void;
  /** Words, for a language or a different wording. */
  labels?: Partial<TourLabels>;
  /** How long a step waits for its element before it is skipped, in ms. 2000 by default. */
  waitMs?: number;
  /** How long a step looks only for its first selector, in ms. 600 by default. */
  preferMs?: number;
}

/** Re-checks for a missing target this often, in ms. */
export const TOUR_POLL_MS = 100;
/** While a step shows, its target is measured again this often as well, for layouts that change without an event. */
export const TOUR_TRACK_MS = 250;
export const TOUR_WAIT_MS = 2000;
export const TOUR_PREFER_MS = 600;

/** The card keeps this far from the screen's edges, and this far from the spotlight (CSS: --space-4, --space-3). */
const MARGIN = 16;
const GAP = 12;

export interface TourBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}
export type TourPlacement = 'bottom' | 'top' | 'end' | 'start' | 'over';
export interface TourCardPosition {
  readonly top: number;
  readonly left: number;
  readonly placement: TourPlacement;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)));

/**
 * Where the card goes: below the target if there is room, else above, else to the right, else to the left (the
 * other way round in a right-to-left page is the CSS's business: this speaks of physical sides), else over the lower
 * part of the screen. Always inside the screen's margins.
 */
export function placeTourCard(target: TourBox, card: { width: number; height: number }, screen: { width: number; height: number }): TourCardPosition {
  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const across = clamp(target.left, MARGIN, screen.width - card.width - MARGIN);
  const down = clamp(target.top, MARGIN, screen.height - card.height - MARGIN);
  if (screen.height - bottom - GAP - MARGIN >= card.height) return { top: bottom + GAP, left: across, placement: 'bottom' };
  if (target.top - GAP - MARGIN >= card.height) return { top: target.top - GAP - card.height, left: across, placement: 'top' };
  if (screen.width - right - GAP - MARGIN >= card.width) return { top: down, left: right + GAP, placement: 'end' };
  if (target.left - GAP - MARGIN >= card.width) return { top: down, left: target.left - GAP - card.width, placement: 'start' };
  return { top: clamp(screen.height - card.height - MARGIN, MARGIN, screen.height), left: across, placement: 'over' };
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

/** The first element, over the selectors in order, that is on screen. A selector that does not parse matches nothing. */
export function findTourTarget(target: string | readonly string[], onlyFirst = false): HTMLElement | null {
  const selectors = typeof target === 'string' ? [target] : onlyFirst ? target.slice(0, 1) : target;
  for (const selector of selectors) {
    let found: NodeListOf<HTMLElement>;
    try {
      found = document.querySelectorAll<HTMLElement>(selector);
    } catch {
      continue;
    }
    for (const el of found) if (isVisible(el)) return el;
  }
  return null;
}

const boxOf = (el: HTMLElement): TourBox => {
  const rect = el.getBoundingClientRect();
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
};
const sameBox = (a: TourBox, b: TourBox): boolean => a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

const prefersReducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSheet = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(width < 600px)').matches;

interface Shown {
  readonly index: number;
  readonly box: TourBox;
}

/**
 * A guided tour: a spotlight on one element of the page and a small card beside it. It never traps the page: the page
 * stays usable, nothing is made inert, and Escape or "Skip tour" ends it at any step.
 *
 * Each step waits up to `waitMs` for its element to be on screen (the owner may be navigating there), scrolls it into
 * view, and follows it as the page scrolls or resizes. A step whose element never appears is skipped without a word,
 * in the direction the person was going. The previous card stays until the next step is ready, so focus is not lost
 * between steps; focus goes to the card when a step first shows, and back to where it was when the tour ends. Each step
 * is announced politely. Below 600 px the card is a sheet at the bottom of the screen and the target is scrolled
 * clear of it. Only opacity and transform ever animate, with the motion tokens, and nothing moves under reduced motion.
 */
export function Tour(props: TourProps): ReactElement | null {
  const { steps, isOpen, index, onIndexChange, onClose, waitMs = TOUR_WAIT_MS, preferMs = TOUR_PREFER_MS } = props;
  const labels: TourLabels = { ...TOUR_LABELS, ...props.labels };
  const step = isOpen ? steps[index] : undefined;
  const stepId = step?.id;

  // the latest of everything the effects below read, so that a new function from the owner restarts nothing
  const live = useRef({ steps, index, onIndexChange, onClose, waitMs, preferMs });
  useLayoutEffect(() => {
    live.current = { steps, index, onIndexChange, onClose, waitMs, preferMs };
  });

  const [shown, setShown] = useState<Shown | null>(null);
  const [position, setPosition] = useState<TourCardPosition | null>(null);
  const [retry, setRetry] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const direction = useRef<1 | -1>(1);
  const anyShown = useRef(false);
  const lost = useRef(false);

  // opening and closing: a clean slate, and at the end focus goes back to where it was
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    anyShown.current = false;
    direction.current = 1;
    opener.current = null;
    return () => {
      setShown(null);
      setPosition(null);
      const back = opener.current;
      opener.current = null;
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const finish = useCallback((outcome: TourOutcome) => live.current.onClose(outcome), []);

  // a step: wait for its element, scroll it into view, show it; or give up quietly and move on
  useEffect(() => {
    if (stepId === undefined) return undefined;
    const current = live.current.steps[live.current.index];
    if (current === undefined) return undefined;
    let tries = 0;
    const attempts = Math.max(1, Math.ceil(live.current.waitMs / TOUR_POLL_MS));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;

    const reveal = (el: HTMLElement): void => {
      lost.current = false;
      const at = live.current.index;
      const viewport = window.innerHeight;
      const before = boxOf(el);
      const fits = before.top >= 0 && before.top + before.height <= viewport;
      if (!fits && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: before.height > viewport * 0.7 ? 'start' : 'center', inline: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
      const commit = (): void => {
        const box = boxOf(el);
        // as a sheet, the card covers the bottom of the screen: keep the target above it
        const sheet = cardRef.current?.getBoundingClientRect().height ?? 0;
        if (isSheet() && sheet > 0 && box.top + box.height > viewport - sheet - MARGIN) {
          window.scrollBy({ top: box.top + box.height - (viewport - sheet - MARGIN), behavior: 'auto' });
        }
        anyShown.current = true;
        setShown({ index: at, box: boxOf(el) });
      };
      commit();
      // a smooth scroll is followed by the tracker below; the card's height is only known once it has shown
      frame = requestAnimationFrame(() => {
        if (isSheet()) commit();
      });
    };

    const skip = (): void => {
      const { steps: all, index: at, onIndexChange: change } = live.current;
      const next = at + direction.current;
      if (next >= 0 && next < all.length) return change(next);
      if (direction.current < 0) {
        // nothing earlier can be shown: go forward again from here
        direction.current = 1;
        if (at + 1 < all.length) return change(at + 1);
      }
      finish(anyShown.current ? 'finished' : 'dismissed');
    };

    const poll = (): void => {
      const el = findTourTarget(current.target, tries * TOUR_POLL_MS < live.current.preferMs);
      if (el !== null) return reveal(el);
      tries += 1;
      if (tries >= attempts) return skip();
      timer = setTimeout(poll, TOUR_POLL_MS);
    };
    poll();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [stepId, retry, finish]);

  // while a step shows: follow its element, and if it goes away, wait for it again as for a new step
  const shownIndex = shown?.index;
  const shownId = shownIndex === undefined ? undefined : steps[shownIndex]?.id;
  useEffect(() => {
    if (!isOpen || shownIndex === undefined) return undefined;
    const target = live.current.steps[shownIndex]?.target;
    if (target === undefined) return undefined;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const el = findTourTarget(target);
      if (el === null) {
        if (!lost.current && live.current.index === shownIndex) {
          lost.current = true;
          setRetry((n) => n + 1);
        }
        return;
      }
      const box = boxOf(el);
      setShown((now) => (now === null || now.index !== shownIndex || sameBox(now.box, box) ? now : { index: shownIndex, box }));
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    const interval = setInterval(schedule, TOUR_TRACK_MS);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    const el = findTourTarget(target);
    if (el !== null) observer?.observe(el);
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      clearInterval(interval);
      observer?.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [isOpen, shownIndex, shownId]);

  // the card goes where there is room, measured before it is painted
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (shown === null || card === null) return;
    const next = placeTourCard(shown.box, { width: card.offsetWidth, height: card.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
    setPosition((now) => (now !== null && now.top === next.top && now.left === next.left && now.placement === next.placement ? now : next));
  }, [shown]);

  // each step is said once, and focus goes to the card unless it is already on one of the card's buttons
  useEffect(() => {
    if (shownIndex === undefined) return;
    const { steps: all } = live.current;
    const now = all[shownIndex];
    if (now === undefined) return;
    announce(`${labels.step(shownIndex + 1, all.length)}. ${now.title}. ${now.body}`);
    const card = cardRef.current;
    if (card === null || card.contains(document.activeElement)) return;
    // Where focus is as the first card takes it: whatever opened the tour has finished with it by now (a dialog
    // or a menu has closed and given focus back), where at the moment of opening it may be about to go.
    if (opener.current === null && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) opener.current = document.activeElement;
    card.focus({ preventScroll: true });
  }, [shownIndex, shownId]);

  // Escape ends it, from anywhere on the page, unless something else (a dialog, a menu) has taken the key
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) finish('dismissed');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, finish]);

  if (!isOpen || shown === null) return null;
  const at = steps[shown.index];
  if (at === undefined) return null;
  const last = shown.index === steps.length - 1;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;
  const vars = {
    '--tour-top': `${shown.box.top}px`,
    '--tour-left': `${shown.box.left}px`,
    '--tour-right': `${viewportWidth - shown.box.left - shown.box.width}px`,
    '--tour-bottom': `${viewportHeight - shown.box.top - shown.box.height}px`,
    ...(position === null ? {} : { '--tour-card-top': `${position.top}px`, '--tour-card-left': `${position.left}px` }),
  } as CSSProperties;

  return createPortal(
    <div className={styles.root} style={vars} data-component="tour">
      <div className={styles.spot} data-motion="fade" aria-hidden="true" />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label={labels.region}
        tabIndex={-1}
        className={styles.card}
        data-motion="rise"
        data-placement={position?.placement ?? 'bottom'}
      >
        <p className={styles.progress}>{labels.step(shown.index + 1, steps.length)}</p>
        <h2 className={styles.title}>{at.title}</h2>
        <p className={styles.body}>{at.body}</p>
        <div className={styles.footer}>
          <Button variant="quiet" onPress={() => finish('dismissed')}>
            {labels.skip}
          </Button>
          <div className={styles.moves}>
            {shown.index > 0 ? (
              <Button
                variant="secondary"
                onPress={() => {
                  direction.current = -1;
                  live.current.onIndexChange(shown.index - 1);
                }}
              >
                {labels.back}
              </Button>
            ) : null}
            <Button
              variant="primary"
              onPress={() => {
                if (last) return finish('finished');
                direction.current = 1;
                live.current.onIndexChange(shown.index + 1);
              }}
            >
              {last ? labels.done : labels.next}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
