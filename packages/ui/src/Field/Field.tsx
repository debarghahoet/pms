import type { ReactElement } from 'react';
import { FieldError, Label, Text } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Field.module.css';

/** The words every field shows around its control (CMP-20). TextField and Select take these. */
export interface FieldProps {
  /** The visible label, in 09 §9.2's words. Every control has one; placeholders never replace it. */
  label: string;
  /** Guidance under the label (UX-23), joined to the control's `aria-describedby`. */
  description?: string;
  /**
   * The caller's validation result, in 09 §9.5's form: what happened, then what to do. While it is
   * set, the control is marked invalid and the message shows under it (LS-9: in the submit's frame).
   */
  errorMessage?: string;
}

/** The field's root class: label, guidance, control and error in one column, 6 apart. */
export const fieldClass = cx(styles.field);

/**
 * CMP-20's parts, in reading order around the control. They must render inside a React Aria field
 * (TextField, Select), which gives each its id and joins guidance and error to the control's
 * `aria-describedby`; wrapped around a control from outside they would be linked to nothing.
 */
export function FieldLabel({ label }: { label: string }): ReactElement {
  return <Label className={cx(styles.label)}>{label}</Label>;
}

export function FieldDescription({ description }: { description: string | undefined }): ReactElement | null {
  return description ? <Text slot="description" className={cx(styles.description)}>{description}</Text> : null;
}

/** Rendered only while the field is invalid: the shape and the words, so not by colour alone (UX-09). */
export function FieldErrorMessage({ errorMessage }: { errorMessage: string | undefined }): ReactElement {
  return (
    <FieldError className={cx(styles.error)}>
      <Icon name="error" size="sm" className={cx(styles.icon)} />
      {errorMessage}
    </FieldError>
  );
}
