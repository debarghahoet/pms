import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { prefersReducedMotion } from '../media.ts';
import { MARGIN, type TourBox, type TourCardPosition, boxOf, findTourTarget, isSheet, placeTourCard, sameBox } from './geometry.ts';
import {
  TOUR_LABELS, TOUR_POLL_MS, TOUR_PREFER_MS, TOUR_TRACK_MS, TOUR_WAIT_MS, type TourLabels, type TourOutcome, type TourProps,
} from './tourTypes.ts';

interface Shown {
  readonly index: number;
  readonly box: TourBox;
}

export interface TourState {
  /** The step on show and where its target is, or null while a step waits for its element. */
  readonly shown: Shown | null;
  /** Where the card goes, once it has been measured. */
  readonly position: TourCardPosition | null;
  readonly labels: TourLabels;
  readonly cardRef: RefObject<HTMLDivElement | null>;
  /** Ends the tour, by whichever way. */
  readonly finish: (outcome: TourOutcome) => void;
  /** Back (-1) or Next (+1) from the step on show; a step that cannot be shown is skipped in this direction. */
  readonly go: (direction: 1 | -1, from: number) => void;
}

/**
 * The tour's engine: waits for each step's element, scrolls it into view, follows it, places the card, announces the
 * step, moves focus and gives it back, and ends on Escape. It owns the timing and the measuring, and draws nothing.
 */
export function useTour(props: TourProps): TourState {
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

  const go = useCallback((way: 1 | -1, from: number) => {
    direction.current = way;
    live.current.onIndexChange(from + way);
  }, []);
  return { shown, position, labels, cardRef, finish, go };
}

