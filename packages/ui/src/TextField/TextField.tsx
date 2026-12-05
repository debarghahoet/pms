import type { ReactElement, Ref } from 'react';
import { Input, TextField as AriaTextField, type TextFieldProps as AriaTextFieldProps } from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import styles from './TextField.module.css';

export type TextFieldProps = Omit<AriaTextFieldProps,
  | 'children' | 'className' | 'style' | 'render' | 'type' | 'isInvalid' | 'validate' | 'validationBehavior'
  | 'isDisabled' | 'isReadOnly' | 'maxLength' | 'minLength' | 'pattern'> & FieldProps & {
  /**
   * text by default; search for filter inputs; url for links (with `inputmode="url"`); password for
   * a secret, such as staging's access code, so password managers fill it (08 §A4.1a, WCAG 3.3.8).
   */
  type?: 'text' | 'search' | 'url' | 'password';
  /** md by default; sm only inside table rows (12 §3.0.1). Both are 44 below 600 px. */
  size?: 'sm' | 'md';
  className?: string;
  /** The `<input>`. */
  ref?: Ref<HTMLInputElement>;
};

/**
 * CMP-03. A single-line text input inside its Field (CMP-20): label, optional guidance, the input,
 * and the caller's error. Errors come from the caller's validation (08 §2.6's shared schemas, run
 * at submit, LS-9), so React Aria validates nothing itself and the browser never blocks a submit.
 * There is no `maxLength`: pasted text is never cut silently (CMP-03); the counter and the message
 * say what is over.
 */
export function TextField(props: TextFieldProps): ReactElement {
  const { label, description, errorMessage, type = 'text', size = 'md', className, ref, inputMode, ...rest } = props;
  const mode = inputMode ?? (type === 'url' ? 'url' : undefined);
  return (
    <AriaTextField
      {...rest}
      type={type}
      {...(mode ? { inputMode: mode } : {})}
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, className)}
      data-component="text-field"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      <Input {...(ref ? { ref } : {})} className={cx(styles.input)} data-size={size} />
      <FieldErrorMessage errorMessage={errorMessage} />
    </AriaTextField>
  );
}
