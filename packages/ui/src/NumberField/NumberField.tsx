import { type ReactElement, type Ref, useId } from 'react';
import {
  Group, I18nProvider, Input, NumberField as AriaNumberField, type NumberFieldProps as AriaNumberFieldProps,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import styles from './NumberField.module.css';

/** Numbers are grouped as 09 §9.4 writes them (59,00,000), whatever the page's own locale. */
const LOCALE = 'en-IN';

export type NumberFieldProps = Omit<AriaNumberFieldProps,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior' | 'isDisabled' | 'isReadOnly'
  | 'value' | 'defaultValue' | 'onChange' | 'minValue' | 'maxValue' | 'step' | 'isWheelDisabled' | 'aria-describedby'> & FieldProps & {
  /** The number (controlled); null while the field is empty. Leave it out to let the field keep its own. */
  value?: number | null;
  defaultValue?: number;
  /**
   * Called when a number is committed: on blur, on Enter, and on each arrow-key step; not on every
   * keystroke. null means the field was emptied.
   */
  onChange?: (value: number | null) => void;
  /** The least and greatest values; a number outside them is brought back in when it is committed. */
  min?: number;
  max?: number;
  /** What the up and down arrow keys add and take away, and what a committed number snaps to. Default 1. */
  step?: number;
  /** What the number counts, shown after it inside the control ("%", "leads") and read as its description. */
  unit?: string;
  placeholder?: string;
  /** md by default; sm only inside table rows. Both are 44 below 600 px. */
  size?: 'sm' | 'md';
  className?: string;
  /** The `<input>`. */
  ref?: Ref<HTMLInputElement>;
};

/**
 * A number inside its Field (CMP-20), typed as text with a numeric keyboard, then parsed and
 * written back with en-IN grouping when it is committed. The unit sits inside the same box, so
 * the box's size depends on neither. The wheel never changes the value. Errors come from the
 * caller, as TextField's do; `formatOptions` passes through for decimals or a currency.
 */
export function NumberField(props: NumberFieldProps): ReactElement {
  const {
    label, description, errorMessage, value, defaultValue, onChange, min, max, step, unit, placeholder, size = 'md', className, ref,
    ...rest
  } = props;
  const unitId = useId();
  return (
    <I18nProvider locale={LOCALE}>
      <AriaNumberField
        {...rest}
        {...(value !== undefined ? { value: value ?? Number.NaN } : {})}
        {...(defaultValue !== undefined ? { defaultValue } : {})}
        {...(min !== undefined ? { minValue: min } : {})}
        {...(max !== undefined ? { maxValue: max } : {})}
        {...(step !== undefined ? { step } : {})}
        {...(unit ? { 'aria-describedby': unitId } : {})}
        onChange={(next) => onChange?.(Number.isNaN(next) ? null : next)}
        isWheelDisabled
        isInvalid={errorMessage !== undefined}
        validationBehavior="aria"
        className={cx(fieldClass, className)}
        data-component="number-field"
      >
        <FieldLabel label={label} />
        <FieldDescription description={description} />
        <Group className={cx(styles.control)} data-size={size}>
          <Input {...(ref ? { ref } : {})} {...(placeholder !== undefined ? { placeholder } : {})} className={cx(styles.input)} />
          {unit ? <span id={unitId} className={styles.unit}>{unit}</span> : null}
        </Group>
        <FieldErrorMessage errorMessage={errorMessage} />
      </AriaNumberField>
    </I18nProvider>
  );
}
