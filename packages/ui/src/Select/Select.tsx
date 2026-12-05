import type { ReactElement, ReactNode, Ref } from 'react';
import {
  Select as AriaSelect, type SelectProps as AriaSelectProps, Button, Collection, Header, type Key, ListBox, ListBoxItem,
  type ListBoxItemProps, ListBoxSection, SelectValue,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { FieldDescription, FieldErrorMessage, FieldLabel, type FieldProps, fieldClass } from '../Field/Field.tsx';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import styles from './Select.module.css';

export type SelectProps<T extends object> = Omit<AriaSelectProps<T>,
  | 'children' | 'className' | 'style' | 'render' | 'isInvalid' | 'validate' | 'validationBehavior' | 'isDisabled'
  | 'selectionMode' | 'selectedKey' | 'defaultSelectedKey' | 'onSelectionChange'> & FieldProps & {
  /** `SelectItem`s, `SelectSection`s, or a function of `items` that returns them. */
  children: ReactNode | ((item: T) => ReactElement);
  /** The options, for a list built from data. */
  items?: Iterable<T>;
  /** md by default; sm only inside table rows (12 §3.0.1). Both are 44 below 600 px. */
  size?: 'sm' | 'md';
  className?: string;
  /** The trigger, the field's one focusable element: for focusing it from code, as TextField's `ref` is its input. */
  ref?: Ref<HTMLButtonElement>;
};

/**
 * CMP-07. One choice from a list, inside its Field (CMP-20). The trigger shows the value, or the
 * placeholder, and a chevron, and fills the field's width, so choosing, or a list still loading,
 * changes nothing's size. With no options yet it can't open. The list is a Popover (CMP-15), so it
 * stacks at --z-popover and pushes nothing. Errors come from the caller, as TextField's do.
 */
export function Select<T extends object>(props: SelectProps<T>): ReactElement {
  const { label, description, errorMessage, items, children, size = 'md', className, ref, ...rest } = props;
  return (
    <AriaSelect
      {...rest}
      isInvalid={errorMessage !== undefined}
      validationBehavior="aria"
      className={cx(fieldClass, styles.root, className)}
      data-component="select"
    >
      <FieldLabel label={label} />
      <FieldDescription description={description} />
      <Button {...(ref ? { ref } : {})} className={cx(styles.trigger)} data-size={size}>
        <SelectValue className={cx(styles.value)} />
        <Icon name="chevron" direction="down" className={cx(styles.chevron)} />
      </Button>
      <FieldErrorMessage errorMessage={errorMessage} />
      <Popover className={cx(styles.popover)}>
        <ListBox<T> {...(items ? { items } : {})}>
          {children}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}

export type SelectItemProps = Omit<ListBoxItemProps, 'children' | 'className' | 'style' | 'textValue' | 'href'> & {
  /** The option's words: plain text, which also serves type-ahead. Long labels wrap. */
  children: string;
};

/** One option. A tick marks the chosen one, so it isn't shown by colour alone (1.4.1). */
export function SelectItem({ children, ...props }: SelectItemProps): ReactElement {
  return (
    <ListBoxItem {...props} textValue={children} className={cx(styles.option)}>
      <span className={styles.text}>{children}</span>
      <Icon name="check" className={cx(styles.tick)} />
    </ListBoxItem>
  );
}

export type SelectSectionProps<T extends object> = {
  id?: Key;
  /** The group's heading, which also names the group (`role="group"`). */
  title: string;
} & (
  /** The section's options from data, and how to draw each */
  | { items: Iterable<T>; children: (item: T) => ReactElement }
  /** or its `SelectItem`s */
  | { items?: undefined; children: ReactNode }
);

/** A titled group of options: the persona picker groups personas by team (08 §A4.1a). */
export function SelectSection<T extends object>(props: SelectSectionProps<T>): ReactElement {
  return (
    <ListBoxSection {...(props.id !== undefined ? { id: props.id } : {})}>
      <Header className={cx(styles.header)}>{props.title}</Header>
      {props.items ? <Collection items={props.items}>{props.children}</Collection> : props.children}
    </ListBoxSection>
  );
}
