// The body of a form that comes in parts (docs/design/ui-standards.md: long forms in steps, short ones whole): a short form is one
// part, drawn without the step list or Previous and Next; a long one is the kit's FormSteps. Pair it with `useSteps`.
import { FormSteps, type FormStepsLabels } from '@pms/ui';
import { Fragment, type ReactNode } from 'react';
import styles from './steps.module.css';
import type { StepPart, Steps } from './useSteps.ts';

/** The Drawer's `className` for a drawer whose parts come one at a time: the same height at every part on a phone. */
export const STEP_SHEET: string = styles.sheet ?? '';

/** A form of this many parts or fewer is one part: it fits a drawer without the step list. Longer ones come a part at a time. */
export const SHORT_FORM = 4;

/** Whether a form of this many parts comes a part at a time (`oneStepIfShort` leaves it as it is): the footer of one that does has Previous and Next. */
export const comesInParts = (count: number): boolean => count > SHORT_FORM;

/**
 * `parts` as they are for a long form, and as one part for a short one. `gap` is what sits between the parts of a short form:
 * `groups` when each part is a group of fields (20), `fields` when each is a single field (12).
 */
export function oneStepIfShort(parts: readonly StepPart[], gap: 'groups' | 'fields'): StepPart[] {
  const first = parts[0];
  if (first === undefined || parts.length < 2 || comesInParts(parts.length)) return [...parts];
  return [
    {
      id: 'all',
      label: first.label,
      ...(parts.every((part) => part.done !== undefined) ? { done: parts.every((part) => part.done === true) } : {}),
      owns: (fieldId) => parts.some((part) => part.owns(fieldId)),
      content: (
        <div className={gap === 'groups' ? styles.groups : styles.fields}>
          {parts.map((part) => (
            <Fragment key={part.id}>{part.content}</Fragment>
          ))}
        </div>
      ),
    },
  ];
}

/** A part of a long form with several fields in it: they sit 12 apart, not the step list's 20 (which is for groups of fields). */
export function stepFields(content: ReactNode): ReactNode {
  return <div className={styles.step}>{content}</div>;
}

export interface StepBodyProps {
  steps: Steps;
  /** Names the step list ("Parts of this check-in"). */
  label: string;
  labels: FormStepsLabels;
}

export function StepBody({ steps, label, labels }: StepBodyProps): ReactNode {
  const only = steps.steps.length === 1 ? steps.steps[0] : undefined;
  if (only !== undefined) return only.content;
  return <FormSteps aria-label={label} steps={steps.steps} current={steps.current} onCurrentChange={steps.onCurrentChange} labels={labels} />;
}
