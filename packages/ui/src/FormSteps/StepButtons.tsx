import { type ReactElement, type ReactNode, createContext, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import styles from './StepButtons.module.css';

/** The words of the step buttons: the part of `FormStepsLabels` they read. */
export interface StepButtonLabels {
  previous: string;
  next: string;
  /** Why Previous does nothing on the first part ("This is the first part"): its reason, never a silent disabled button. */
  first: string;
}

/** Which part a stepped form is on, as the footer's buttons need it. */
export interface StepsSpec {
  /** The part shown, from 0. */
  index: number;
  total: number;
  labels: StepButtonLabels;
  onChange: (index: number) => void;
}

/**
 * How a `FormSteps` inside a `FormShell` tells the form which part it is on, so the form's own footer draws Previous, Next and the submit
 * (ui-standards 4, Drawer: "its frame and buttons never move"). `null` for none: the steps are gone.
 */
export const StepsRegistry = createContext<((spec: StepsSpec | null) => void) | null>(null);

/** The slot's occupant that is not for this part: hidden from sight, the tab order and assistive technology, but drawn, so the slot keeps its width. */
const UNUSED = { 'data-unused': '', inert: true, 'aria-hidden': true } as const;

export interface StepButtonsProps extends StepsSpec {
  /** While the form is not there yet: the id of the words saying why (the loading state's reason), and Next is held with it, as Previous is on the first part. */
  heldReasonId?: string | undefined;
  /** The last part's action ("Submit feedback"), in the slot Next has before it. It is in the page, unseen, until the last part, so the slot is as wide as the wider of the two. */
  children?: ReactNode;
  className?: string | undefined;
}

/**
 * The buttons of a form that comes in parts, for a drawer's footer: Previous, then one slot that holds Next on every part but the last and
 * the last part's action on the last. Both are always drawn and the one that is not for this part is hidden, so each slot keeps its place and
 * width on every part: nothing in the footer moves, and the hint beside it keeps its place too. Previous is on the first part too, disabled
 * with its reason. A `FormShell` draws these for its `FormSteps`; a drawer that keeps its own footer puts this in it.
 */
export function StepButtons({ index, total, labels, onChange, heldReasonId, children, className }: StepButtonsProps): ReactElement {
  const firstId = useId();
  const last = index >= total - 1;
  return (
    <span className={cx(styles.root, className)} data-component="step-buttons" data-last={last || undefined}>
      <VisuallyHidden elementType="span" id={firstId}>
        {labels.first}
      </VisuallyHidden>
      <Button type="button" variant="secondary" onPress={() => onChange(index - 1)} {...(index === 0 ? { disabledReasonId: heldReasonId ?? firstId } : {})}>
        {labels.previous}
      </Button>
      <span className={styles.primary}>
        <span className={styles.slot} data-slot="next" {...(last ? UNUSED : {})}>
          <Button type="button" variant="secondary" onPress={() => onChange(index + 1)} {...(heldReasonId === undefined ? {} : { disabledReasonId: heldReasonId })}>
            {labels.next}
          </Button>
        </span>
        {children === undefined || children === null ? null : (
          <span className={styles.slot} data-slot="last" {...(last ? {} : UNUSED)}>
            {children}
          </span>
        )}
      </span>
    </span>
  );
}
