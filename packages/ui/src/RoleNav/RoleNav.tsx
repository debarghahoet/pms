import type { ReactElement } from 'react';
import { Link } from 'react-aria-components';
import { cx } from '../cx.ts';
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

/**
 * CMP-65, the `primary` variant: the header's navigation by basis. Links navigate through the app's
 * RouterProvider. The `narrow` variant (a "Menu" button below 600 px, D95) waits for CMP-14 Menu;
 * TODO(AG-09 CMP-14): add it then. Until it does, the items wrap below 600 px.
 */
export function RoleNav({ items, current }: RoleNavProps): ReactElement {
  return (
    <nav aria-label="Main" className={styles.root} data-component="role-nav" data-variant="primary">
      {/* role="list": Safari drops a list's semantics when its markers are removed */}
      <ul className={styles.list} role="list">
        {items.map((item) => {
          const at = current?.id === item.id ? current.at : undefined;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className={cx(styles.link)}
                {...(at ? { 'aria-current': at === 'page' ? 'page' : 'true' } : {})}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
