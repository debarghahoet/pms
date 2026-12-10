import type { ReactElement, Ref } from 'react';
import { Button } from '../Button/Button.tsx';
import '../motion.css';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import type { TourPlacement } from './geometry.ts';
import styles from './Tour.module.css';
import type { TourLabels } from './tourTypes.ts';

export interface TourCardProps {
  ref: Ref<HTMLDivElement>;
  labels: TourLabels;
  /** The step's place, counting from 0, and how many steps there are. */
  index: number;
  total: number;
  title: string;
  body: string;
  placement: TourPlacement;
  /** Faded out (and 8 px lower) between steps; it stays in the page, so a button that has focus keeps it. */
  away?: boolean;
  /** Before the first step shows: drawn, so it can be measured, but out of reach of pointer, keyboard and screen reader. */
  hidden?: boolean;
  onSkip: () => void;
  onBack: () => void;
  onNext: () => void;
}

/** The small card beside the spotlight: the step's place, its words, and Skip, Back and Next (Done on the last). It holds no state and calls the API of nothing. */
export function TourCard({ ref, labels, index, total, title, body, placement, away = false, hidden = false, onSkip, onBack, onNext }: TourCardProps): ReactElement {
  const last = index === total - 1;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label={labels.region}
      tabIndex={-1}
      className={styles.card}
      data-motion="swap-rise"
      data-swap={away || hidden ? 'out' : undefined}
      data-placement={placement}
      {...(hidden ? { inert: true, 'aria-hidden': true } : {})}
    >
      {/* a long step scrolls here, in the kit's ScrollArea, with Skip, Back and Next kept in view */}
      <div className={styles.words}>
        <ScrollArea aria-label={title}>
          <div className={styles.text}>
            <p className={styles.progress}>{labels.step(index + 1, total)}</p>
            <h2 className={styles.title}>{title}</h2>
            <p className={styles.body}>{body}</p>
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
            {last ? labels.done : labels.next}
          </Button>
        </div>
      </div>
    </div>
  );
}
