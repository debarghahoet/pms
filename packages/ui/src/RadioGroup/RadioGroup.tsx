import { type ReactElement, type ReactNode, useId, useState } from 'react';
import {
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  type RadioGroupProps as AriaRadioGroupProps,
  type RadioProps as AriaRadioProps,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import styles from './RadioGroup.module.css';

export type RadioGroupProps = Omit<AriaRadioGroupProps,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior'
  | 'isDisabled' | 'isReadOnly' | 'orientation'> & FieldProps & {
  /** inline: short options on one line ("No · Yes"); stacked: options with descriptions, one per line. */
  layout?: 'inline' | 'stacked';
  /** Radio elements. Pre-select the default UX-04 names ("No", "Keep open", "Meets") with `defaultValue`. */
  children: ReactNode;
  /**
   * One Field shown right after the group while `when` is chosen (09 SCR-04: Concern "Yes" →
   * "What needs to change, and by when?"). `label` is that field's label: choosing `when`
   * announces "[label] added", and focus stays on the radio.
   */
  reveal?: { when: string; label: string; field: ReactNode };
  className?: string;
};

/**
 * CMP-06. A group of radios in Field (CMP-20). Arrow keys move and select; Tab leaves the group
 * (09 §10.3). React Aria gives it `role="radiogroup"`, named by its label.
 */
export function RadioGroup(props: RadioGroupProps): ReactElement {
  const { label, description, errorMessage, layout = 'inline', children, reveal, className, value, defaultValue, onChange, ...rest } = props;
  const [own, setOwn] = useState<string | null>(defaultValue ?? null);
  const chosen = value !== undefined ? value : own;

  const choose = (next: string): void => {
    setOwn(next);
    onChange?.(next);
    if (reveal && next === reveal.when && chosen !== reveal.when) announce(`${reveal.label} added`);
  };

  return (
    <div className={cx(styles.root, className)} data-component="radio-group">
      <AriaRadioGroup
        {...rest}
        {...(value !== undefined ? { value } : {})}
        {...(defaultValue !== undefined ? { defaultValue } : {})}
        onChange={choose}
        isInvalid={errorMessage !== undefined}
        validationBehavior="aria"
        className={cx(fieldClass)}
        orientation={layout === 'inline' ? 'horizontal' : 'vertical'}
        data-layout={layout}
      >
        <FieldLabel label={label} />
        <FieldDescription description={description} />
        <div className={styles.options}>{children}</div>
        <FieldErrorMessage errorMessage={errorMessage} />
      </AriaRadioGroup>
      {reveal && chosen === reveal.when ? reveal.field : null}
    </div>
  );
}

export type RadioProps = Omit<AriaRadioProps, 'children' | 'className' | 'style' | 'render' | 'isDisabled'> & {
  /** The option's words, a 09 §9.2 term. */
  children: string;
  /** stacked only: one line under the words, read as the radio's description. */
  description?: string;
};

/** One option: the circle, its words and an optional description. */
export function Radio({ children, description, ...props }: RadioProps): ReactElement {
  const labelId = useId();
  const descriptionId = useId();
  // the label element wraps the description too, so the name is set to the words alone
  return (
    <AriaRadio
      {...props}
      {...(description ? { 'aria-labelledby': labelId, 'aria-describedby': descriptionId } : {})}
      className={cx(styles.option)}
    >
      <span className={styles.circle} aria-hidden="true">
        <svg className={styles.dot} viewBox="0 0 14 14" focusable="false">
          <circle cx="7" cy="7" r="3" />
        </svg>
      </span>
      <span id={labelId} className={styles.label}>{children}</span>
      {description ? <span id={descriptionId} className={styles.description}>{description}</span> : null}
    </AriaRadio>
  );
}
