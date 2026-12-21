import type { ReactElement } from 'react';
import { Radio as AriaRadio, RadioGroup as AriaRadioGroup } from 'react-aria-components';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { FAMILY_GLYPH, type StateFamily } from '../StatusChip/StatusChip.tsx';
import { cx } from '../cx.ts';
import styles from './StatusChoice.module.css';

export interface StatusChoiceOption {
  value: string;
  /** The state in words (from the area's copy). */
  label: string;
  /** The state's family, from the SPA's one `stateTone` map. */
  family: StateFamily;
  /** The family's strong shade (a solid chip), as `StatusChip`'s. */
  strong?: boolean;
  /** A shape of its own in place of the family's. */
  glyph?: IconName;
}

export type StatusChoiceProps = FieldProps & {
  options: readonly StatusChoiceOption[];
  /** The chosen option's value, or null for none yet. */
  value: string | null;
  onChange: (value: string) => void;
  className?: string;
};

/**
 * A choice between states as a row of colour-coded status chips (ui-standards: never radio buttons). All options are on view, one
 * press picks. Underneath it is a radio group: one tab stop, arrow keys move and choose, named by its label. Every chip has the same
 * fixed width and height, so choosing changes only the colours.
 */
export function StatusChoice({ label, description, errorMessage, options, value, onChange, className }: StatusChoiceProps): ReactElement {
  return (
    <div className={cx(styles.root, className)} data-component="status-choice">
      <AriaRadioGroup
        value={value ?? ''}
        onChange={onChange}
        isInvalid={errorMessage !== undefined}
        validationBehavior="aria"
        className={cx(fieldClass)}
        orientation="horizontal"
      >
        <FieldLabel label={label} />
        <FieldDescription description={description} />
        <div className={styles.options}>
          {options.map((option) => (
            <AriaRadio
              key={option.value}
              value={option.value}
              className={cx(styles.chip)}
              data-family={option.family}
              data-strong={option.strong === true ? '' : undefined}
            >
              <Icon name={option.glyph ?? FAMILY_GLYPH[option.family]} size="sm" />
              <span className={styles.text}>{option.label}</span>
            </AriaRadio>
          ))}
        </div>
        <FieldErrorMessage errorMessage={errorMessage} />
      </AriaRadioGroup>
    </div>
  );
}
