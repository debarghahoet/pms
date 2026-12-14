import { type ReactElement, type ReactNode, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { StepsRegistry } from './StepButtons.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { prefersReducedMotion } from '../media.ts';
import '../motion.css';
import styles from './FormSteps.module.css';

/** More parts than this are never listed inline: a long or data-driven set shows "Part 2 of 6" at every width (ui-standards 4, Scale). */
export const FORM_STEPS_INLINE_MAX = 4;

/** One part of a form shown one at a time. */
export interface FormStep {
  /** Its key; unique among the steps. */
  id: string;
  /** Its name in the step list ("Goals"). One line; a long name fades out at its edge. */
  label: string;
  /** Ticked in the list once the part is complete. Left out, never ticked. */
  done?: boolean | undefined;
  /** The part's fields. Only the current step's content is in the page. */
  content: ReactNode;
}

export interface FormStepsLabels {
  /** The step list's quiet words on a narrow screen: "Part 2 of 4". */
  position: (current: number, total: number) => string;
  /** The nav buttons. */
  previous: string;
  next: string;
  /** Why Previous does nothing on the first part ("This is the first part"): its reason, never a silent disabled button. */
  first: string;
  /** Read after a step's name when it is complete ("done"); the tick alone is not enough. */
  done: string;
}

export interface FormStepsProps {
  /** Names the step list ("Parts of the review"). */
  'aria-label': string;
  steps: readonly FormStep[];
  /** The step shown, from 0. The caller owns it, so it can move to a part with an error. */
  current: number;
  onCurrentChange: (index: number) => void;
  labels: FormStepsLabels;
  className?: string;
}

/**
 * A long form as parts shown one at a time: a compact step list (each part named, the done ones ticked, the current one marked, any of them
 * a press away) and the current part's fields. Below 600 px, and at every width when there are more than four parts, the list is "Part 2 of 4"
 * instead. It draws no buttons and no footer, and no form of its own: Previous, Next and the submit are in the drawer's fixed footer, where
 * they keep their place on every part (`StepButtons`). Put it inside a `FormShell`, which draws them in its footer for it (and keeps autosave,
 * the sticky footer and the leave guard the form's), and let the form's `validate` check the current part before it moves on; in a drawer
 * that keeps its own footer, put a `StepButtons` there. When the step changes the new part takes focus, so a keyboard or a screen
 * reader lands on it. The parts that are not shown are not in the page, so the form keeps their values in its own state, not in the fields.
 */
export function FormSteps({ 'aria-label': label, steps, current, onCurrentChange, labels, className }: FormStepsProps): ReactElement {
  const total = steps.length;
  const compact = total > FORM_STEPS_INLINE_MAX;
  const index = Math.min(Math.max(0, current), Math.max(0, total - 1));
  const step = steps[index];
  const panel = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // the part on show and the one just left: the new part fades in from the side the person is going to, and the old one fades away
  // over it (motion.css's step-*); the frame, the step list and the buttons never move
  const latest = useRef({ index, content: step?.content });
  const [travel, setTravel] = useState<{ way: 'next' | 'back'; left: ReactNode; id: number } | null>(null);
  useLayoutEffect(() => {
    const was = latest.current;
    if (was.index !== index && !prefersReducedMotion()) setTravel({ way: index > was.index ? 'next' : 'back', left: was.content, id: (travel?.id ?? 0) + 1 });
  }, [index]);
  useLayoutEffect(() => {
    latest.current = { index, content: step?.content };
  });
  useEffect(() => {
    if (travel === null) return undefined;
    const timer = setTimeout(() => setTravel(null), 600); // where an animation never ends (a hidden tab), the old part does not linger
    return () => clearTimeout(timer);
  }, [travel]);
  const panelId = useId();
  // inside a FormShell: tell it which part this is, so its footer draws Previous, Next and the submit in slots that stay put
  const register = useContext(StepsRegistry);
  const change = useRef(onCurrentChange);
  useLayoutEffect(() => {
    change.current = onCurrentChange;
  });
  const onChange = useCallback((at: number): void => change.current(at), []);
  const { previous, next, first: firstWords } = labels;
  useLayoutEffect(() => {
    register?.({ index, total, labels: { previous, next, first: firstWords }, onChange });
  }, [register, index, total, previous, next, firstWords, onChange]);
  useLayoutEffect(() => () => register?.(null), [register]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    panel.current?.focus({ preventScroll: false });
  }, [index]);
  return (
    <div className={cx(styles.root, className)} data-component="form-steps">
      <nav aria-label={label} className={styles.nav} data-compact={compact || undefined}>
        <p className={styles.position} aria-live="polite" data-part="position">
          {labels.position(index + 1, total)}
        </p>
        {compact ? null : (
          <ol className={styles.list}>
            {steps.map((item, at) => (
              <li key={item.id} className={styles.item} data-done={item.done === true || undefined} {...(at === index ? { 'aria-current': 'step' as const } : {})}>
                <Button variant="quiet" size="sm" type="button" aria-controls={panelId} onPress={() => onCurrentChange(at)}>
                  <span className={styles.mark} aria-hidden="true">
                    {item.done === true ? <Icon name="check" size="sm" /> : at + 1}
                  </span>
                  <span className={styles.name}>{item.label}</span>
                  {item.done === true ? <VisuallyHidden elementType="span">{`, ${labels.done}`}</VisuallyHidden> : null}
                </Button>
              </li>
            ))}
          </ol>
        )}
      </nav>
      <div ref={panel} id={panelId} className={styles.panel} role="group" aria-label={step?.label ?? label} tabIndex={-1} data-part="panel">
        <div className={styles.content} {...(travel === null ? {} : { 'data-motion': `step-${travel.way}` })}>
          {step?.content}
        </div>
        {travel === null ? null : (
          <div key={travel.id} className={styles.leaving} data-motion={`step-out-${travel.way}`} aria-hidden="true" inert>
            <div className={styles.content}>{travel.left}</div>
          </div>
        )}
      </div>
    </div>
  );
}
