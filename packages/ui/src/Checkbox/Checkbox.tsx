import type { ReactElement, ReactNode } from 'react';
import {
  CheckboxButton, CheckboxField, type CheckboxFieldProps as AriaCheckboxFieldProps, CheckboxGroup as AriaCheckboxGroup,
  type CheckboxGroupProps as AriaCheckboxGroupProps,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import styles from './Checkbox.module.css';

export type CheckboxProps = Omit<AriaCheckboxFieldProps,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior' | 'isDisabled'
  | 'isReadOnly'> & FieldProps & {
  className?: string;
};

/**
 * DESIGN.md's checkbox: a 16 px box and its words, which are part of the target, on a row of at
 * least the control's height. `isSelected`, `defaultSelected` and `onChange(isSelected)` hold the
 * tick; `isIndeterminate` draws a dash for "some of them". Guidance sits under the words and the
 * caller's error under that, both read as the checkbox's description. Inside a CheckboxGroup,
 * give each one a `value`; the group then holds the selection and shows the error.
 */
export function Checkbox({ label, description, errorMessage, className, ...rest }: CheckboxProps): ReactElement {
  return (
    <CheckboxField
      {...rest}
      {...(errorMessage !== undefined ? { isInvalid: true } : {})}
      validationBehavior="aria"
      className={cx(styles.root, className)}
      data-component="checkbox"
    >
      <CheckboxButton className={cx(styles.option)}>
        <span className={styles.box} aria-hidden="true">
          {/* both marks are drawn, not backgrounds, so forced-colours mode keeps them; one shows at a time */}
          <svg className={styles.mark} viewBox="0 0 14 14" fill="none" focusable="false">
            <path className={styles.tick} d="m3 7.25 2.75 2.75 5.25-6" />
            <path className={styles.dash} d="M3.5 7h7" />
          </svg>
        </span>
        <span className={styles.label}>{label}</span>
      </CheckboxButton>
      {description !== undefined || errorMessage !== undefined ? (
        <div className={styles.notes}>
          <FieldDescription description={description} />
          <FieldErrorMessage errorMessage={errorMessage} />
        </div>
      ) : null}
    </CheckboxField>
  );
}

export type CheckboxGroupProps = Omit<AriaCheckboxGroupProps,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior' | 'isDisabled'
  | 'isReadOnly'> & FieldProps & {
  /** Checkbox elements, each with a `value`. */
  children: ReactNode;
  className?: string;
};

/**
 * Several checkboxes under one label, in Field (CMP-20): `value`, `defaultValue` and `onChange`
 * hold the chosen values as strings. React Aria gives it `role="group"`, named by its label.
 */
export function CheckboxGroup(props: CheckboxGroupProps): ReactElement {
  const { label, description, errorMessage, children, className, ...rest } = props;
  return (
    <AriaCheckboxGroup
      {...rest}
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, className)}
      data-component="checkbox-group"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      <div className={styles.options}>{children}</div>
      <FieldErrorMessage errorMessage={errorMessage} />
    </AriaCheckboxGroup>
  );
}
