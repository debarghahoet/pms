import { type CSSProperties, type ReactElement, useState } from 'react';
import { createPortal } from 'react-dom';
import '../motion.css';
import { type TourBox, dimPath } from './geometry.ts';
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

/**
 * The spotlight's two cut-outs, and which one is open. Going from one target to the next on a page, the cut-out at the new target
 * opens while the old one closes, so the dim round them is one surface that never changes. Each keeps its place while it is
 * closing, and takes the next target only once it has closed.
 */
interface Cutouts {
  readonly boxes: readonly [TourBox | null, TourBox | null];
  /** The cut-out that is open (or opening). */
  readonly open: 0 | 1;
  /** The step the open cut-out is on. */
  readonly index: number;
  /** Whether it was open when this was last worked out: only then does a new step go to the other cut-out. */
  readonly lit: boolean;
}

/**
 * A guided tour: a dim over the page with a cut-out round one element of it (the spotlight), and a small card beside it. It never
 * traps the page: the page stays usable, nothing is made inert, and Escape or "Skip tour" ends it at any step.
 *
 * Each step waits up to `waitMs` for its element (the owner may be navigating there), lets it come to rest, scrolls
 * it into view, and follows it as the page scrolls or resizes. A step whose element never appears is skipped without
 * a word, in the direction the person was going. The tour begins with the dim fading in, then the spotlight fading in on the first
 * target as the card rises into place. Back or Next to a target on the same page, in view and still, glides the card to its new
 * place while the spotlight cross-fades and the words change inside it. A target that needs a scroll or another page closes the
 * spotlight (the dim stays whole) and fades the card out; both come back at the next target once it has settled. Finishing fades
 * everything out together. The card stays in the page throughout, so focus is not lost between steps; focus goes to the card when
 * a step first shows, and back to where it was when the tour ends. Each step is announced politely. Below 600 px the card is a
 * sheet at the bottom of the screen and the target is scrolled clear of it.
 *
 * The cut-outs and the card are placed with `translate`, their layout boxes pinned to the screen's corner, so a move is never a layout
 * shift. Only opacity and transform animate, with the motion tokens, and nothing moves under reduced motion. The timing and measuring
 * are `useTour`'s; the card is `TourCard`'s; this draws the dim and the cut-outs and places them.
 */
export function Tour(props: TourProps): ReactElement | null {
  const { steps, isOpen } = props;
  const { shown, away, content, gliding, closing, position, labels, cardRef, finish, go } = useTour(props);

  // which cut-out holds which target, worked out while drawing: a new step on the page goes to the closed cut-out
  const [cut, setCut] = useState<Cutouts>({ boxes: [null, null], open: 0, index: -1, lit: false });
  const lit = shown !== null && !away;
  const box = shown === null ? null : snap(shown.box);
  let next = cut;
  if (box !== null && shown !== null) {
    const flips = cut.lit && cut.index !== shown.index;
    const open = flips ? ((1 - cut.open) as 0 | 1) : cut.open;
    const same = cut.boxes[open];
    if (flips || cut.index !== shown.index || same === null || same.left !== box.left || same.top !== box.top || same.width !== box.width || same.height !== box.height) {
      const boxes: [TourBox | null, TourBox | null] = [cut.boxes[0], cut.boxes[1]];
      boxes[open] = box;
      next = { boxes, open, index: shown.index, lit };
    }
  }
  if (next === cut && cut.lit !== lit) next = { ...cut, lit };
  if (next !== cut) setCut(next);

  if (!isOpen) return null;
  if (steps[content] === undefined) return null;
  // Back and Next act on the step on show; while the card is away (faded out, between steps) they do nothing, so a
  // second press cannot count from the wrong step. Skip tour always works.
  const from = shown?.index ?? content;
  const last = content === steps.length - 1;
  const vars = position === null ? undefined : ({ '--tour-card-x': `${position.left}px`, '--tour-card-y': `${position.top}px` } as CSSProperties);
  const slot = (at: 0 | 1): ReactElement => {
    const b = next.boxes[at];
    const open = lit && next.open === at;
    const place = b === null ? undefined : ({ '--tour-x': `${b.left}px`, '--tour-y': `${b.top}px`, '--tour-width': `${b.width}px`, '--tour-height': `${b.height}px` } as CSSProperties);
    return (
      <div key={at} className={styles.slot} style={place} data-open={open ? '' : undefined} data-slot={at}>
        <div className={styles.cover} />
        <div className={styles.ring} />
      </div>
    );
  };
  const holes = next.open === 0 ? [next.boxes[0], next.boxes[1]] : [next.boxes[1], next.boxes[0]];

  return createPortal(
    <div
      className={styles.root}
      style={vars}
      data-component="tour"
      data-state={shown === null ? 'waiting' : away ? 'moving' : 'shown'}
      data-closing={closing ? '' : undefined}
    >
      {/* the dim: the whole screen less the cut-outs. It fades in as the tour begins; nothing in it changes between steps, only the cut-outs' covers */}
      <div className={styles.screen} data-motion="fade" aria-hidden="true">
        <div className={styles.dim} style={{ clipPath: dimPath(holes) }} />
        {slot(0)}
        {slot(1)}
      </div>
      <TourCard
        ref={cardRef}
        labels={labels}
        words={steps}
        index={content}
        placement={position?.placement ?? 'bottom'}
        away={away}
        gliding={gliding}
        hidden={shown === null}
        onSkip={() => finish('dismissed')}
        onBack={() => (away ? undefined : go(-1, from))}
        onNext={() => (away ? undefined : last ? finish('finished') : go(1, from))}
      />
    </div>,
    document.body,
  );
}
