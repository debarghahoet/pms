import type { ReactElement, Ref } from 'react';
import { Input, TextField as AriaTextField, type TextFieldProps as AriaTextFieldProps } from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import styles from './DateInput.module.css';

export type DateInputProps = Omit<AriaTextFieldProps,
  | 'children' | 'className' | 'style' | 'render' | 'type' | 'inputMode' | 'isInvalid' | 'validate' | 'validationBehavior'
  | 'isDisabled' | 'isReadOnly' | 'maxLength' | 'minLength' | 'pattern' | 'autoComplete'> & Omit<FieldProps, 'description'> & {
  /** `time` only for the maintenance notice's start and end (SCR-22). */
  type?: 'date' | 'time';
  size?: 'sm' | 'md';
  className?: string;
  ref?: Ref<HTMLInputElement>;
} & (
    | { min?: undefined; max?: undefined; description?: string }
    /**
     * The allowed range, as the native input takes it (`yyyy-mm-dd`, or `hh:mm`), needs its words in
     * `description` too ("between Mon 1 Feb and today"): native pickers don't announce their limits
     * consistently (12). The type requires them.
     */
    | { min?: string; max?: string; description: string }
  );

/**
 * CMP-09. A native `<input type="date">` (or `time`) in Field (CMP-20), never React Aria's
 * DatePicker (D80). Its value is the native string, `yyyy-mm-dd`. Put the zone in the label,
 * "Check-in date (IST)" (09 SCR-14). The caller checks the range and passes 09's message as
 * `errorMessage` ("The date must be between Mon 1 Feb and today.").
 */
export function DateInput(props: DateInputProps): ReactElement {
  const { label, description, errorMessage, type = 'date', min, max, size = 'md', className, ref, ...rest } = props;
  return (
    <AriaTextField
      {...rest}
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, className)}
      data-component="date-input"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      <Input
        {...(ref ? { ref } : {})}
        type={type}
        {...(min !== undefined ? { min } : {})}
        {...(max !== undefined ? { max } : {})}
        className={cx(styles.input)}
        data-size={size}
      />
      <FieldErrorMessage errorMessage={errorMessage} />
    </AriaTextField>
  );
}
