import { type CSSProperties, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import '../motion.css';
import type { TourBox } from './geometry.ts';
import styles from './Tour.module.css';
import { TourCard } from './TourCard.tsx';
import type { TourProps } from './tourTypes.ts';
import { useTour } from './useTour.ts';

/** A box on whole pixels, its edges rounded rather than its size, so that it never drifts by one. */
const snap = (box: TourBox): TourBox => {
  const left = Math.round(box.left);
  const top = Math.round(box.top);
  return { left, top, width: Math.round(box.left + box.width) - left, height: Math.round(box.top + box.height) - top };
};

/** `data-swap="out"` for the motion utility, or no attribute at all when in. */
const out = (isOut: boolean): 'out' | undefined => (isOut ? 'out' : undefined);

/**
 * A guided tour: a spotlight on one element of the page and a small card beside it. It never traps the page: the page
 * stays usable, nothing is made inert, and Escape or "Skip tour" ends it at any step.
 *
 * Each step waits up to `waitMs` for its element (the owner may be navigating there), lets it come to rest, scrolls
 * it into view, and follows it as the page scrolls or resizes. A step whose element never appears is skipped without
 * a word, in the direction the person was going. Between steps the spotlight closes (the dim stays) and the card fades
 * out, so nothing points at a page that is changing; both come back at the next target once it has settled. The card
 * stays in the page throughout, so focus is not lost between steps; focus goes to the card when a step first shows,
 * and back to where it was when the tour ends. Each step is announced politely. Below 600 px the card is a sheet at
 * the bottom of the screen and the target is scrolled clear of it.
 *
 * The spotlight and the card are placed with `translate`, their layout boxes pinned to the screen's corner, so a move
 * is never a layout shift. Only opacity and transform animate, with the motion tokens (motion.css's swap), and
 * nothing moves under reduced motion. The timing and measuring are `useTour`'s; the card is `TourCard`'s; this draws
 * the spotlight and places them.
 */
export function Tour(props: TourProps): ReactElement | null {
  const { steps, isOpen } = props;
  const { shown, away, content, position, labels, cardRef, finish, go } = useTour(props);

  if (!isOpen) return null;
  if (steps[content] === undefined) return null;
  // Back and Next act on the step on show; while the card is away (faded out, between steps) they do nothing, so a
  // second press cannot count from the wrong step. Skip tour always works.
  const from = shown?.index ?? content;
  const last = content === steps.length - 1;
  // whole pixels: the cover then meets the dim edge to edge, with no half-covered seam between them, and the ring is crisp
  const box = shown === null ? undefined : snap(shown.box);
  const vars = {
    ...(box === undefined ? {} : { '--tour-x': `${box.left}px`, '--tour-y': `${box.top}px`, '--tour-width': `${box.width}px`, '--tour-height': `${box.height}px` }),
    ...(position === null ? {} : { '--tour-card-x': `${position.left}px`, '--tour-card-y': `${position.top}px` }),
  } as CSSProperties;

  return createPortal(
    <div className={styles.root} style={vars} data-component="tour" data-state={shown === null ? 'waiting' : away ? 'moving' : 'shown'}>
      {/* the dim with its cut-out; between steps the cover fills the cut-out and the ring fades, so the dim is whole */}
      <div className={styles.spot} data-motion="swap" data-swap={out(shown === null)} aria-hidden="true">
        <div className={styles.cover} data-motion="swap" data-swap={out(!away)} />
        <div className={styles.ring} data-motion="swap" data-swap={out(away)} />
      </div>
      <TourCard
        ref={cardRef}
        labels={labels}
        words={steps}
        index={content}
        placement={position?.placement ?? 'bottom'}
        away={away}
        hidden={shown === null}
        onSkip={() => finish('dismissed')}
        onBack={() => (away ? undefined : go(-1, from))}
        onNext={() => (away ? undefined : last ? finish('finished') : go(1, from))}
      />
    </div>,
    document.body,
  );
}
