import type { ReactElement, Ref } from 'react';
import {
  ComboBox as AriaComboBox, type ComboBoxProps as AriaComboBoxProps, Button, Group, Input, ListBox, ListBoxItem, Text,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import { Icon } from '../Icon/Icon.tsx';
import '../motion.css';
import { Popover } from '../Popover/Popover.tsx';
import styles from './ComboBox.module.css';

/** One option: its key, its words, and an optional second line (a person's team, a goal's owner). */
export interface ComboBoxItem {
  id: string;
  /** Plain text: shown in the list, written to the input when chosen, and matched while typing. */
  label: string;
  description?: string;
}

export type ComboBoxProps = Omit<AriaComboBoxProps<ComboBoxItem>,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior' | 'isDisabled' | 'isReadOnly'
  | 'items' | 'defaultItems' | 'selectionMode' | 'selectedKey' | 'defaultSelectedKey' | 'onSelectionChange' | 'value'
  | 'defaultValue' | 'onChange' | 'allowsEmptyCollection' | 'allowsCustomValue' | 'defaultFilter' | 'formValue'> & FieldProps & {
  /** The options to offer now. They may arrive, or change, at any time. */
  items: readonly ComboBoxItem[];
  /** The chosen option's id (controlled); null for none. Leave it out to let the field keep its own. */
  selectedKey?: string | null;
  defaultSelectedKey?: string;
  /** Called with the chosen id, or null when the choice is cleared (the input emptied). */
  onSelectionChange?: (key: string | null) => void;
  /**
   * Who narrows the list as the person types. `local`: the field, by the label containing the text.
   * `remote`: the caller, who searches with `inputValue` and passes the results as `items`, which are
   * shown as given. The default is `remote` when `onInputChange` is set, otherwise `local`.
   * With `remote`, keep the chosen item in `items` whatever the search returns: the input takes its
   * label from there, and empties on blur when the chosen item is missing.
   */
  filtering?: 'local' | 'remote';
  /** A search is running: the indicator turns in the chevron's place, and an empty list says `loadingText`. */
  isLoading?: boolean;
  /** Shown in the list when nothing matches. */
  emptyText?: string;
  /** Shown in the list while `isLoading` and there are no items yet. */
  loadingText?: string;
  placeholder?: string;
  /** md by default; sm only inside table rows. Both are 44 below 600 px. */
  size?: 'sm' | 'md';
  className?: string;
  /** The `<input>`, the field's one focusable element. */
  ref?: Ref<HTMLInputElement>;
};

/**
 * A searchable single choice inside its Field (CMP-20): type to narrow the list, or open it with
 * the chevron or the arrow keys. The control is one fixed box, so searching, loading and choosing
 * change nothing's size; the list is a Popover (CMP-15) and pushes nothing. Errors come from the
 * caller, as TextField's and Select's do.
 */
export function ComboBox(props: ComboBoxProps): ReactElement {
  const {
    label, description, errorMessage, items, selectedKey, defaultSelectedKey, onSelectionChange, filtering, isLoading = false,
    emptyText = 'No matches', loadingText = 'Loading…', placeholder, size = 'md', className, ref, ...rest
  } = props;
  const remote = (filtering ?? (rest.onInputChange ? 'remote' : 'local')) === 'remote';
  return (
    <AriaComboBox<ComboBoxItem>
      {...rest}
      {...(remote ? { items } : { defaultItems: items })}
      {...(selectedKey !== undefined ? { value: selectedKey } : {})}
      {...(defaultSelectedKey !== undefined ? { defaultValue: defaultSelectedKey } : {})}
      onChange={(key) => onSelectionChange?.(key === null ? null : String(key))}
      allowsEmptyCollection
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, className)}
      data-component="combo-box"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      {/* the bordered box: it only draws, so it is no group of its own for assistive technology */}
      <Group role="presentation" className={cx(styles.control)} data-size={size} data-loading={isLoading || undefined}>
        <Input {...(ref ? { ref } : {})} {...(placeholder !== undefined ? { placeholder } : {})} className={cx(styles.input)} />
        {/* one cell: the chevron and the indicator swap by visibility, so loading moves nothing */}
        <Button className={cx(styles.toggle)}>
          <Icon name="chevron" direction="down" className={cx(styles.chevron)} />
          <span className={styles.busy} data-motion={isLoading ? 'spin' : undefined}>
            <Icon name="spinner" />
          </span>
        </Button>
      </Group>
      <FieldErrorMessage errorMessage={errorMessage} />
      <Popover className={cx(styles.popover)}>
        <ListBox<ComboBoxItem>
          className={cx(styles.list)}
          renderEmptyState={() => <div className={styles.empty}>{isLoading ? loadingText : emptyText}</div>}
        >
          {(item) => (
            <ListBoxItem id={item.id} textValue={item.label} className={cx(styles.option)}>
              <span className={styles.words}>
                <Text slot="label" className={cx(styles.text)}>{item.label}</Text>
                {item.description ? <Text slot="description" className={cx(styles.detail)}>{item.description}</Text> : null}
              </span>
              <Icon name="check" className={cx(styles.tick)} />
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaComboBox>
  );
}
