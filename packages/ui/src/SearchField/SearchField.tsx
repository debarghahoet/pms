import type { ReactElement, Ref } from 'react';
import { Button, Input, SearchField as AriaSearchField } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './SearchField.module.css';

export interface SearchFieldProps {
  /**
   * What it searches, in words ("Search names and emails"): the label, drawn inside the field while it is empty, and the field's accessible
   * name. The label is never a line above the field (ui-standards 3.6), and a placeholder alone is never the name.
   */
  label: string;
  /** The text (controlled), or leave both `value` and `defaultValue` out to let the field keep its own. */
  value?: string;
  defaultValue?: string;
  /** Every change, at once. Debounce it where it reads a list: that is the caller's job, so what is typed always shows. */
  onChange?: (value: string) => void;
  /** Enter. */
  onSubmit?: (value: string) => void;
  /** The clear button's name. "Clear search" by default. */
  clearLabel?: string;
  autoFocus?: boolean;
  /** A guided tour's landmark on the field. */
  tour?: string;
  className?: string;
  /** The `<input>`: for focusing it from code. */
  ref?: Ref<HTMLInputElement>;
}

/**
 * A compact search for a toolbar or a popover: one control high (36, 44 below 600 px), the label inside as the empty field's words, a search
 * glyph before it and a clear button after it, shown once there is text to clear (its room is held, so typing moves nothing). Escape or the
 * clear button empties it. Place it with the toolbar's filters in the end slot, in one row.
 *
 * Usage: `<SearchField label="Search names and emails" value={text} onChange={setText} />`; the caller waits a moment before it reads the list.
 */
export function SearchField(props: SearchFieldProps): ReactElement {
  const { label, value, defaultValue, onChange, onSubmit, clearLabel = 'Clear search', autoFocus, tour, className, ref } = props;
  return (
    <AriaSearchField
      aria-label={label}
      {...(value !== undefined ? { value } : {})}
      {...(defaultValue !== undefined ? { defaultValue } : {})}
      {...(onChange ? { onChange } : {})}
      {...(onSubmit ? { onSubmit } : {})}
      {...(autoFocus ? { autoFocus } : {})}
      className={cx(styles.root, className)}
      data-component="search-field"
      {...(tour === undefined ? {} : { 'data-tour': tour })}
    >
      <Icon name="search" className={cx(styles.glyph)} />
      <Input {...(ref ? { ref } : {})} placeholder={label} className={cx(styles.input)} />
      <Button aria-label={clearLabel} className={cx(styles.clear)}>
        <Icon name="cross" size="sm" />
      </Button>
    </AriaSearchField>
  );
}
