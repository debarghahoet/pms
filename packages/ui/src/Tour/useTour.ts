import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { prefersReducedMotion } from '../media.ts';
import { MARGIN, type TourBox, type TourCardPosition, boxOf, findTourTarget, isSheet, isVisible, placeTourCard, sameBox } from './geometry.ts';
import {
  TOUR_GLIDE_SLACK_MS, TOUR_GLIDE_STILL_MS, TOUR_LABELS, TOUR_POLL_MS, TOUR_PREFER_MS, TOUR_SCROLL_START_MS, TOUR_SETTLE_FRAMES, TOUR_SETTLE_MS, TOUR_TRACK_MS, TOUR_WAIT_MS,
  type TourLabels, type TourOutcome, type TourProps, type TourStep,
} from './tourTypes.ts';

interface Shown {
  readonly index: number;
  readonly box: TourBox;
}

export interface TourState {
  /** The step the spotlight is on and where its target is, or null until the first step shows. */
  readonly shown: Shown | null;
  /**
   * True while the spotlight is closed and the card has faded out: until the first step shows, and from Back, Next or
   * a target that goes away until the next target has come to rest.
   */
  readonly away: boolean;
  /** The step whose words the card holds: the one on show, or the next once the card has faded out for it. */
  readonly content: number;
  /** The card is gliding to its new place (Back or Next on one page): its `translate` transitions, and nothing fades. */
  readonly gliding: boolean;
  /** Finishing or skipping: everything is fading out together, and the tour ends when that has finished. */
  readonly closing: boolean;
  /** Where the card goes, once it has been measured. */
  readonly position: TourCardPosition | null;
  readonly labels: TourLabels;
  readonly cardRef: RefObject<HTMLDivElement | null>;
  /** Ends the tour, by whichever way. */
  readonly finish: (outcome: TourOutcome) => void;
  /** Back (-1) or Next (+1) from the step on show; a step that cannot be shown is skipped in this direction. */
  readonly go: (direction: 1 | -1, from: number) => void;
}

/** A motion token as the page has it now, in ms: 0 where there is none (no stylesheet) and under reduced motion. */
function tokenMs(name: string): number {
  if (typeof document === 'undefined') return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return 0;
  return raw.endsWith('ms') ? n : raw.endsWith('s') ? n * 1000 : 0;
}

/** Back or Next between these two steps stays on one page: the same route, or no route named for one of them. */
const samePage = (a: TourStep, b: TourStep): boolean => a.route === undefined || b.route === undefined || a.route === b.route;

/** The longest of an element's transitions as its styles stand now, delay included, in ms: 0 with none, or under reduced motion. */
function transitionMs(el: Element | null): number {
  if (el === null) return 0;
  const style = getComputedStyle(el);
  const times = (value: string | undefined): number[] =>
    (value ?? '').split(',').map((part) => {
      const n = Number.parseFloat(part);
      if (Number.isNaN(n)) return 0;
      return part.trim().endsWith('ms') ? n : n * 1000;
    });
  const delays = times(style.transitionDelay);
  return Math.max(0, ...times(style.transitionDuration).map((d, i) => d + (delays[i % delays.length] ?? 0)));
}

/**
 * The tour's engine: waits for each step's element, lets it come to rest, scrolls it into view, follows it, places the
 * card, announces the step, moves focus and gives it back, and ends on Escape. It owns the timing and the measuring,
 * and draws nothing.
 *
 * Two ways to go from one step to the next (ui-standards, Guided tour). When the next target is on the same page, already in
 * view and still, the card glides to its new place while the spotlight cross-fades from the old target to the new one and the
 * words change inside the card: nothing closes, so nothing flickers. When the next target needs a scroll or another page,
 * Back or Next closes the spotlight and fades the card out at once, before the owner navigates; the card's words change only
 * once it has gone; and the next step shows only when its target has kept the same box for a few frames (the page has
 * arrived, a smooth scroll has ended). So the spotlight opens once, where the target rests, and never jumps from the old
 * page's leftovers to the new page's target. The first step waits for the dim to have faded in; finishing fades everything out
 * together before the owner is told.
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
  const [content, setContent] = useState<number | null>(null);
  // the step Back or Next was pressed on, while the owner has not moved yet (it may be navigating)
  const [leaving, setLeaving] = useState<number | null>(null);
  // the step a glide is going to: the card stays, and the step is shown once its target is found still and in view
  const [pending, setPending] = useState<number | null>(null);
  // the card's `translate` transitions, from the commit that moves it until it has arrived
  const [gliding, setGliding] = useState(false);
  // finishing: everything fades out together, and the owner is told when it has
  const [closing, setClosing] = useState(false);
  // the step's element went away while it showed, and is being waited for again
  const [lost, setLost] = useState(false);
  const [retry, setRetry] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const direction = useRef<1 | -1>(1);
  const anyShown = useRef(false);
  const mountedAt = useRef(0);
  const closingRef = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // the step a glide has been asked to go to, read by the step's effect when the owner has moved
  const pendingGlide = useRef<number | null>(null);
  const glidingRef = useRef(false);

  const away = shown === null || lost || leaving === index || (shown.index !== index && pending !== index);
  // when the card began to fade out, so that its words change only once it has gone
  const awaySince = useRef<number | null>(null);
  useLayoutEffect(() => {
    awaySince.current = away ? (awaySince.current ?? performance.now()) : null;
  }, [away]);

  // an owner that does not move on Back or Next gets its step back after `waitMs`
  useEffect(() => {
    if (leaving === null || leaving !== index) return undefined;
    const timer = setTimeout(() => setLeaving(null), live.current.waitMs);
    return () => clearTimeout(timer);
  }, [leaving, index]);

  // a glide that has been asked for but not shown (its owner did not move) is given up after `waitMs`
  useEffect(() => {
    if (pending === null) return undefined;
    const timer = setTimeout(() => setPending(null), live.current.waitMs);
    return () => clearTimeout(timer);
  }, [pending]);

  // the card has arrived: its translate stops transitioning, so that following a scrolling target keeps pace with it
  useEffect(() => {
    glidingRef.current = gliding;
    if (!gliding) return undefined;
    const timer = setTimeout(() => setGliding(false), tokenMs('--motion-slow') + TOUR_GLIDE_SLACK_MS);
    return () => clearTimeout(timer);
  }, [gliding]);

  // opening and closing: a clean slate, and at the end focus goes back to where it was
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    anyShown.current = false;
    direction.current = 1;
    opener.current = null;
    mountedAt.current = performance.now();
    closingRef.current = false;
    return () => {
      clearTimeout(closeTimer.current);
      setShown(null);
      setPosition(null);
      setContent(null);
      setLeaving(null);
      setPending(null);
      setGliding(false);
      setClosing(false);
      setLost(false);
      targetRef.current = null;
      const back = opener.current;
      opener.current = null;
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    };
  }, [isOpen]);

  // Finishing or skipping: everything fades out together (--motion-base, the exit easing) and the owner is told when it is gone;
  // with no motion (a duration of 0) it is told at once
  const finish = useCallback((outcome: TourOutcome) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const ms = tokenMs('--motion-base');
    if (!(ms > 0)) {
      live.current.onClose(outcome);
      return;
    }
    setClosing(true);
    closeTimer.current = setTimeout(() => live.current.onClose(outcome), ms);
  }, []);

  // a step: wait for its element, let it come to rest, scroll it into view, show it; or give up quietly and move on
  useEffect(() => {
    if (stepId === undefined) return undefined;
    const at = live.current.index;
    const current = live.current.steps[at];
    if (current === undefined) return undefined;
    let tries = 0;
    const attempts = Math.max(1, Math.ceil(live.current.waitMs / TOUR_POLL_MS));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;

    const show = (el: HTMLElement, glide = false): void => {
      targetRef.current = el;
      anyShown.current = true;
      setLost(false);
      setLeaving(null);
      setPending(null);
      if (glide) setGliding(true);
      setShown({ index: at, box: boxOf(el) });
    };

    // the room the target has: from the top of the screen down to the card, when the card is a sheet at the bottom
    const roomBelow = (): number => window.innerHeight - (isSheet() ? (cardRef.current?.offsetHeight ?? 0) + MARGIN : 0);
    const fits = (el: HTMLElement): boolean => {
      const box = boxOf(el);
      return box.top >= 0 && box.top + box.height <= roomBelow();
    };
    const bringIntoView = (el: HTMLElement): void => {
      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
      const box = boxOf(el);
      const below = roomBelow();
      // under a sticky header, the page's own scroll padding says how much of the top is covered
      const above = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const tall = box.height > (below - above) * 0.7;
      if (isSheet()) {
        // the card covers the bottom of the screen: the page scrolls so the target is in the middle of what is left
        window.scrollBy({ top: tall ? box.top - above - MARGIN : box.top + box.height / 2 - (above + below) / 2, behavior });
      } else if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest', behavior });
      }
    };

    // The same box TOUR_SETTLE_FRAMES frames running, or TOUR_SETTLE_MS at the most. After a scroll the box must first
    // have moved, unless it has not moved by TOUR_SCROLL_START_MS (then it was where it would stay). With a `limit`, a box that
    // has not come to rest by then calls `unsettled` instead.
    function settle(el: HTMLElement, then: () => void, scrolled = false, limit?: { ms: number; unsettled: () => void }): void {
      const begun = performance.now();
      let last = boxOf(el);
      let calm = 0;
      let moved = !scrolled;
      const tick = (): void => {
        frame = 0;
        if (!el.isConnected || !isVisible(el)) return limit === undefined ? poll() : limit.unsettled();
        const box = boxOf(el);
        if (sameBox(box, last)) calm += 1;
        else {
          calm = 0;
          moved = true;
        }
        last = box;
        const waited = performance.now() - begun;
        if ((calm >= TOUR_SETTLE_FRAMES && (moved || waited >= TOUR_SCROLL_START_MS)) || waited >= (limit?.ms ?? TOUR_SETTLE_MS)) {
          if (limit !== undefined && calm < TOUR_SETTLE_FRAMES) return limit.unsettled();
          return then();
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }

    // after the target has settled: in view, it shows; out of view, it is scrolled to, settles again, and shows
    const arrive = (el: HTMLElement): void => {
      settle(el, () => {
        if (fits(el)) return show(el);
        bringIntoView(el);
        settle(el, () => show(el), true);
      });
    };

    // The long way, between steps: the card has faded out before its words change; then the target settles, is scrolled into view
    // if it must be, settles again, and shows. The first step waits for the dim to have faded in.
    function prepare(el: HTMLElement): void {
      // the card begins to fade out when it goes away (now, if that has not been drawn yet)
      const since = awaySince.current ?? performance.now();
      const wait = anyShown.current
        ? Math.max(0, since + transitionMs(cardRef.current) - performance.now())
        : Math.max(0, mountedAt.current + tokenMs('--motion-slow') - performance.now());
      timer = setTimeout(() => {
        setContent(at);
        arrive(el);
      }, wait);
    }

    // The short way: the card stays, and the target is found where it is, in view and still. It then moves to its new place
    // as the spotlight cross-fades and the words change. Anything else (it moves, it is out of view) is the long way.
    function glide(el: HTMLElement): void {
      const longWay = (): void => {
        setPending(null);
        prepare(el);
      };
      settle(el, () => {
        if (!fits(el)) return longWay();
        setContent(at);
        show(el, true);
      }, false, { ms: TOUR_GLIDE_STILL_MS, unsettled: longWay });
    }

    function skip(): void {
      const { steps: all, index: now, onIndexChange: change } = live.current;
      const next = now + direction.current;
      if (next >= 0 && next < all.length) return change(next);
      if (direction.current < 0) {
        // nothing earlier can be shown: go forward again from here
        direction.current = 1;
        if (now + 1 < all.length) return change(now + 1);
      }
      finish(anyShown.current ? 'finished' : 'dismissed');
    }

    function poll(): void {
      if (current === undefined) return;
      const el = findTourTarget(current.target, tries * TOUR_POLL_MS < live.current.preferMs);
      if (el !== null) return pendingGlide.current === at ? glide(el) : prepare(el);
      if (pendingGlide.current === at) {
        // the target is not here yet: not a glide after all
        setPending(null);
        pendingGlide.current = null;
      }
      tries += 1;
      if (tries >= attempts) return skip();
      timer = setTimeout(poll, TOUR_POLL_MS);
    }
    poll();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [stepId, retry, finish]);

  // While a step shows, the spotlight follows the very element it opened on (never another match of the step's
  // selectors, which is how it used to jump to a leftover of the old page). If the element goes, the spotlight closes
  // and the step waits for it again as for a new step. Nothing is followed while away.
  const shownIndex = shown?.index;
  const shownId = shownIndex === undefined ? undefined : steps[shownIndex]?.id;
  useEffect(() => {
    if (!isOpen || shownIndex === undefined || away) return undefined;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const el = targetRef.current;
      if (el === null || !el.isConnected || !isVisible(el)) {
        if (live.current.index === shownIndex) {
          setLost(true);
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
    if (targetRef.current !== null) observer?.observe(targetRef.current);
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      clearInterval(interval);
      observer?.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [isOpen, shownIndex, shownId, away]);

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

  // Back or Next. A next target on the same page, already in view, is glided to: the card stays and only moves. Anything else closes
  // the spotlight and fades the card out at once, before the owner navigates.
  const go = useCallback((way: 1 | -1, from: number) => {
    if (closingRef.current || pendingGlide.current !== null) return;
    const { steps: all } = live.current;
    const here = all[from];
    const next = all[from + way];
    direction.current = way;
    // a press while the card is still on its way is not another glide: the spotlight closes and the card fades, as for a scroll
    const el = !glidingRef.current && here !== undefined && next !== undefined && samePage(here, next) ? findTourTarget(next.target, true) ?? findTourTarget(next.target) : null;
    const inView = el !== null && (() => {
      const box = boxOf(el);
      return box.top >= 0 && box.top + box.height <= window.innerHeight - (isSheet() ? (cardRef.current?.offsetHeight ?? 0) + MARGIN : 0);
    })();
    if (inView && el !== null) {
      pendingGlide.current = from + way;
      setPending(from + way);
    } else setLeaving(from);
    live.current.onIndexChange(from + way);
  }, []);
  useEffect(() => {
    // a glide is settled one way or the other once the step is shown or given up
    if (pending === null) pendingGlide.current = null;
  }, [pending]);
  return { shown, away, content: content ?? index, gliding, closing, position, labels, cardRef, finish, go };
}
