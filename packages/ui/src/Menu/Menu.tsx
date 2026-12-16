import type { ReactElement } from 'react';
import { Menu as AriaMenu, MenuItem, MenuTrigger, Text } from 'react-aria-components';
import { Button, type ButtonProps } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import styles from './Menu.module.css';

/** One action in the list. */
export interface MenuAction {
  id: string;
  /** Names the action ("Archive goal"), in plain text. */
  label: string;
  /** danger: a destructive action, drawn in the danger ink. Default neutral. */
  tone?: 'default' | 'danger';
  /**
   * Disables the action and says why, on a second line. The item stays reachable with the
   * keyboard and is read with its reason; choosing it does nothing and leaves the menu open.
   */
  disabledReason?: string;
  /** Makes the item a link: choosing it navigates through the app's router. */
  href?: string;
  /** Called when this action is chosen, before the menu's `onAction`. */
  onAction?: () => void;
}

export interface MenuProps {
  /** The trigger's visible words, which name the menu ("Actions", "More for this goal"). */
  label: string;
  /**
   * The trigger's full name, for a menu repeated down a list where the label alone ("Actions") would read the same on
   * every row: "Actions: Q3 revenue". It must begin with the visible label, so speech input that says the label still
   * finds it. Leave it out where the label is unique on the page.
   */
  accessibleName?: string;
  items: readonly MenuAction[];
  /** Called with the chosen action's id; never for a disabled one. */
  onAction?: (id: string) => void;
  /** The trigger's look: secondary by default, quiet inside a row or a card header. */
  variant?: Extract<ButtonProps['variant'], 'secondary' | 'quiet'>;
  /** The trigger's size: md by default, sm inside table rows. */
  size?: Extract<ButtonProps['size'], 'sm' | 'md'>;
  /** Which edge of the trigger the list lines up with: start by default, end for a trigger at a row's end. */
  align?: 'start' | 'end';
  /** A drawing before the words (a filter chip: its kind of filter). */
  leadingIcon?: IconName;
  /**
   * `more`: the trigger is a round button holding three dots, named by `label` ("More for this card"), for a card's header.
   * `button`: words and a caret (default).
   */
  kind?: 'button' | 'more';
  /** The trigger button's class. */
  className?: string;
  /**
   * Holds the trigger while what the menu lists is not known yet (a drawer's footer before its goal is read): the trigger keeps its box, does not
   * open, and is read with this reason, never a silent disabled button. `reasonId` is the id of the element that says why.
   */
  heldReasonId?: string;
}

/**
 * A button that opens a list of actions, in the Popover (CMP-15). Enter, Space or the arrows open
 * it; arrows and type-ahead move; Enter chooses; Escape closes; focus returns to the trigger.
 * The trigger keeps its box whether the list is open or not, and the list is an overlay.
 */
export function Menu(props: MenuProps): ReactElement {
  const { label, accessibleName, items, onAction, variant = 'secondary', size = 'md', align = 'start', leadingIcon, kind = 'button', className, heldReasonId } = props;
  const more = kind === 'more';
  const act = (id: string): void => {
    const item = items.find((candidate) => candidate.id === id);
    if (!item || item.disabledReason !== undefined) return;
    item.onAction?.();
    onAction?.(id);
  };
  return (
    <MenuTrigger>
      <Button
        variant={more ? 'quiet' : variant}
        size={more ? 'sm' : size}
        {...(more ? { shape: 'icon' as const, 'aria-label': accessibleName ?? label } : accessibleName !== undefined ? { 'aria-label': accessibleName } : {})}
        {...(className !== undefined ? { className } : {})}
        {...(heldReasonId !== undefined ? { disabledReasonId: heldReasonId } : {})}
      >
        {more ? (
          <Icon name="more" />
        ) : (
          <span className={styles.trigger}>
            {leadingIcon ? <Icon name={leadingIcon} /> : null}
            {label}
            <Icon name="chevron" direction="down" />
          </span>
        )}
      </Button>
      <Popover placement={align === 'end' ? 'bottom end' : 'bottom start'} className={cx(styles.popover)}>
        <AriaMenu className={cx(styles.menu)} data-component="menu" onAction={(key) => act(String(key))}>
          {items.map((item) => {
            const disabled = item.disabledReason !== undefined;
            return (
              <MenuItem
                key={item.id}
                id={item.id}
                textValue={item.label}
                {...(item.href !== undefined && !disabled ? { href: item.href } : {})}
                {...(disabled ? { shouldCloseOnSelect: false } : {})}
                className={cx(styles.item)}
                data-tone={item.tone ?? 'default'}
                // React Aria writes aria-disabled only for items it also skips; this one stays reachable (12 §3.0.2)
                render={(dom) => ('href' in dom ? <a {...dom} /> : <div {...dom} aria-disabled={disabled || undefined} />)}
              >
                <Text slot="label" className={cx(styles.text)}>{item.label}</Text>
                {disabled ? <Text slot="description" className={cx(styles.reason)}>{item.disabledReason}</Text> : null}
              </MenuItem>
            );
          })}
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  );
}
