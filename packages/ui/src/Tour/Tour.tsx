import { type CSSProperties, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import '../motion.css';
import styles from './Tour.module.css';
import { TourCard } from './TourCard.tsx';
import type { TourProps } from './tourTypes.ts';
import { useTour } from './useTour.ts';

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
 * The timing and measuring are `useTour`'s; the card is `TourCard`'s; this draws the spotlight and places them.
 */
export function Tour(props: TourProps): ReactElement | null {
  const { steps, isOpen } = props;
  const { shown, position, labels, cardRef, finish, go } = useTour(props);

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
      <TourCard
        ref={cardRef}
        labels={labels}
        index={shown.index}
        total={steps.length}
        title={at.title}
        body={at.body}
        placement={position?.placement ?? 'bottom'}
        onSkip={() => finish('dismissed')}
        onBack={() => go(-1, shown.index)}
        onNext={() => (last ? finish('finished') : go(1, shown.index))}
      />
    </div>,
    document.body,
  );
}
