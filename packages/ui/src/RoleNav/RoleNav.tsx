import { type ReactElement, useEffect, useState } from 'react';
import { Dialog, DialogTrigger, Link } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Popover } from '../Popover/Popover.tsx';
import styles from './RoleNav.module.css';

export interface RoleNavItem {
  id: string;
  /** The same label for every team (UX-24). */
  label: string;
  href: string;
}

export interface RoleNavProps {
  /** The items the person may use, already filtered by basis, in 09 §3.1's fixed order. */
  items: readonly RoleNavItem[];
  /**
   * The item holding the current page: `page` when it is the item's own page, `section` when it is another
   * page of the item's section (`/me/access` under Me). Absent on pages outside every section.
   */
  current?: { id: string; at: 'page' | 'section' } | undefined;
}

/** The narrow variant's button, and the name of the list it opens. */
export const NAV_MENU = { button: 'Menu', list: 'Main menu' } as const;

/** The width from which the items sit in the header: 09's wide breakpoint, the one the stylesheet switches on. */
const WIDE = '(min-width: 1024px)';

/**
 * CMP-65: the header's navigation by basis. Links navigate through the app's RouterProvider. Both variants render,
 * and the stylesheet shows one: from 1024 px the items in a row (`primary`), below it one "Menu" button that
 * discloses the same links in the same order in a Popover (`narrow`, D95), which is out of flow, so opening it moves
 * nothing. The closed menu's links are not in the document.
 */
export function RoleNav({ items, current }: RoleNavProps): ReactElement {
  const [open, setOpen] = useState(false);

  // A window widened past the breakpoint hides the button: its menu goes with it.
  useEffect(() => {
    if (!open || typeof window.matchMedia !== 'function') return undefined;
    const wide = window.matchMedia(WIDE);
    const close = (): void => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [open]);

  const mark = (item: RoleNavItem): { 'aria-current'?: 'page' | 'true' } => {
    const at = current?.id === item.id ? current.at : undefined;
    return at ? { 'aria-current': at === 'page' ? 'page' : 'true' } : {};
  };
  // focus lands on where the person is, or on the first link
  const first = items.find((item) => item.id === current?.id) ?? items[0];

  return (
    <nav aria-label="Main" className={styles.root} data-component="role-nav" data-variant="primary">
      {/* role="list": Safari drops a list's semantics when its markers are removed */}
      <ul className={styles.list} role="list">
        {items.map((item) => (
          <li key={item.id}>
            <Link href={item.href} className={cx(styles.link)} {...mark(item)}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className={styles.narrow} data-variant="narrow">
        <DialogTrigger isOpen={open} onOpenChange={setOpen}>
          <Button variant="quiet">
            {NAV_MENU.button}
            <Icon name="chevron" size="sm" />
          </Button>
          <Popover placement="bottom start">
            <Dialog aria-label={NAV_MENU.list} className={cx(styles.menu)}>
              <ul className={styles.menuList} role="list">
                {items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className={cx(styles.menuLink)}
                      autoFocus={item === first}
                      onPress={() => setOpen(false)}
                      {...mark(item)}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Dialog>
          </Popover>
        </DialogTrigger>
      </div>
    </nav>
  );
}
