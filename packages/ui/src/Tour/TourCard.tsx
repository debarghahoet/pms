import type { ReactElement, Ref } from 'react';
import { Button } from '../Button/Button.tsx';
import '../motion.css';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import type { TourPlacement } from './geometry.ts';
import styles from './Tour.module.css';
import type { TourLabels } from './tourTypes.ts';

/** One step's words. */
export interface TourCardWords {
  title: string;
  body: string;
}

export interface TourCardProps {
  ref: Ref<HTMLDivElement>;
  labels: TourLabels;
  /** Every step's words, in order, and the step on the card, counting from 0. */
  words: readonly TourCardWords[];
  index: number;
  placement: TourPlacement;
  /** Faded out between steps; it stays in the page, so a button that has focus keeps it. */
  away?: boolean;
  /** Moving to its new place (Back or Next on one page): its `translate` transitions, and its words change as it goes. */
  gliding?: boolean;
  /** Before the first step shows: drawn, so it can be measured, but out of reach of pointer, keyboard and screen reader. */
  hidden?: boolean;
  onSkip: () => void;
  onBack: () => void;
  onNext: () => void;
}

/**
 * The small card beside the spotlight: the step's place, its words, and Skip, Back and Next (Done on the last). It
 * holds no state and calls the API of nothing.
 *
 * It never changes size between steps (ui-standards, Guided tour): every step's words share one grid cell, the others
 * transparent but keeping their box, so the card is as tall as its tallest step and Skip, Back and Next
 * stay where they are; Next and Done share one cell the same way, so Back does not move on the last step.
 */
export function TourCard({ ref, labels, words, index, placement, away = false, gliding = false, hidden = false, onSkip, onBack, onNext }: TourCardProps): ReactElement {
  const total = words.length;
  const last = index === total - 1;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label={labels.region}
      tabIndex={-1}
      className={styles.card}
      data-motion={away || hidden ? undefined : 'rise'}
      data-away={away || hidden ? '' : undefined}
      data-glide={gliding ? '' : undefined}
      data-placement={placement}
      {...(hidden ? { inert: true, 'aria-hidden': true } : {})}
    >
      {/* a long step scrolls here, in the kit's ScrollArea, with Skip, Back and Next kept in view */}
      <div className={styles.words}>
        <ScrollArea aria-label={words[index]?.title ?? labels.region}>
          <div className={styles.stack}>
            {words.map((step, i) => (
              <div key={i} className={styles.text} aria-hidden={i === index ? undefined : true} data-current={i === index ? '' : undefined}>
                <p className={styles.progress}>{labels.step(i + 1, total)}</p>
                <h2 className={styles.title}>{step.title}</h2>
                <p className={styles.body}>{step.body}</p>
              </div>
            ))}
          </div>
        </ScrollArea>
      </div>
      <div className={styles.footer}>
        <Button variant="quiet" onPress={onSkip}>
          {labels.skip}
        </Button>
        <div className={styles.moves}>
          {index > 0 ? (
            <Button variant="secondary" onPress={onBack}>
              {labels.back}
            </Button>
          ) : null}
          <Button variant="primary" onPress={onNext}>
            <span className={styles.swap}>
              <span aria-hidden={last ? true : undefined}>{labels.next}</span>
              <span aria-hidden={last ? undefined : true}>{labels.done}</span>
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
