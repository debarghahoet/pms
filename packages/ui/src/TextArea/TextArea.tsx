import { type KeyboardEvent, type ReactElement, type Ref, useCallback, useLayoutEffect, useRef } from 'react';
import { TextArea as AriaTextArea, TextField as AriaTextField, type TextFieldProps as AriaTextFieldProps } from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import styles from './TextArea.module.css';

export type TextAreaProps = Omit<AriaTextFieldProps,
  | 'children' | 'className' | 'style' | 'render' | 'type' | 'inputMode' | 'isInvalid' | 'validate' | 'validationBehavior'
  | 'isDisabled' | 'isReadOnly' | 'maxLength' | 'minLength' | 'pattern'> & FieldProps & {
  className?: string;
  ref?: Ref<HTMLTextAreaElement>;
};

/** Browsers with `field-sizing: content` grow the box themselves; others get the height from its scroll height. */
const growsByItself = (): boolean => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

/**
 * CMP-04. A multi-line field in Field (CMP-20): at least 3 lines, then growing with its text, never a
 * fixed height (11 §11.2, 1.4.12). Enter adds a line; Ctrl+Enter (Cmd+Enter on a Mac) submits its
 * form (09 §10.2, 2.1.4).
 */
export function TextArea(props: TextAreaProps): ReactElement {
  const { label, description, errorMessage, className, ref, ...rest } = props;
  const own = useRef<HTMLTextAreaElement | null>(null);

  const setRef = useCallback((el: HTMLTextAreaElement | null) => {
    own.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  }, [ref]);

  // the fallback: fit the box to its text, never below the CSS floor of 3 lines
  const fit = (): void => {
    const el = own.current;
    if (!el || growsByItself()) return;
    const style = getComputedStyle(el);
    const borders = (Number.parseFloat(style.borderBlockStartWidth) || 0) + (Number.parseFloat(style.borderBlockEndWidth) || 0);
    el.style.height = 'auto';
    el.style.height = `${String(el.scrollHeight + borders)}px`;
  };
  useLayoutEffect(fit); // after every render, so a controlled value set from outside fits too

  const submitOnCtrlEnter = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <AriaTextField
      {...rest}
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, className)}
      data-component="text-area"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      <AriaTextArea ref={setRef} className={cx(styles.textarea)} onKeyDown={submitOnCtrlEnter} onInput={fit} />
      <FieldErrorMessage errorMessage={errorMessage} />
    </AriaTextField>
  );
}
