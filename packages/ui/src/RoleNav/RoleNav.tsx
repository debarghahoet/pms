import { type ReactElement, useId } from 'react';
import { Link } from 'react-aria-components';
import { NAV_MENU, useShell } from '../AppShell/shell.ts';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './RoleNav.module.css';

export interface RoleNavItem {
  id: string;
  /** The same label for every team (UX-24). Short, plain words. */
  label: string;
  href: string;
  /** The drawing before the label: the kit's icons. Decorative, since the label is always there (or in the rail's tooltip). */
  icon: IconName;
}

export interface RoleNavGroup {
  id: string;
  /** The small heading above the group's items. */
  label: string;
  items: readonly RoleNavItem[];
}

export interface RoleNavProps {
  /** The groups the person may use, already filtered by what the session gives, in their fixed order. Empty groups are left out by the caller. */
  groups: readonly RoleNavGroup[];
  /**
   * The item holding the current page: `page` when it is the item's own page, `section` when it is another
   * page of the item's section (`/goals/<id>` under Goals). Absent on pages outside every section.
   */
  current?: { id: string; at: 'page' | 'section' } | undefined;
}

export { NAV_MENU };

/**
 * CMP-65: the sidebar's navigation, in groups under small headings, each item an icon and a label. Links navigate
 * through the app's RouterProvider. It reads the shell's state: in the collapsed rail the labels fade out (opacity, so
 * every link keeps its name) and each item gets a tooltip; in the narrow screen's panel the current item takes focus
 * and following a link closes the panel. There is one `<nav>`, and it holds only the links.
 */
export function RoleNav({ groups, current }: RoleNavProps): ReactElement {
  const shell = useShell();
  const prefix = useId();

  const mark = (item: RoleNavItem): { 'aria-current'?: 'page' | 'true' } => {
    const at = current?.id === item.id ? current.at : undefined;
    return at ? { 'aria-current': at === 'page' ? 'page' : 'true' } : {};
  };
  // in the panel, focus lands on where the person is, or on the first link
  const all = groups.flatMap((group) => group.items);
  const first = all.find((item) => item.id === current?.id) ?? all[0];

  return (
    <nav aria-label="Main" className={styles.root} data-component="role-nav" data-variant="primary" data-collapsed={shell.collapsed ? 'true' : 'false'}>
      {/* role="list": Safari drops a list's semantics when its markers are removed */}
      <ul className={styles.groups} role="list">
        {groups.map((group) => {
          const headingId = `${prefix}-${group.id}`;
          return (
            <li key={group.id} className={styles.group}>
              <p id={headingId} className={styles.heading}>
                <span className={styles.headingText}>{group.label}</span>
              </p>
              <ul className={styles.items} role="list" aria-labelledby={headingId}>
                {group.items.map((item) => {
                  const link = (
                    <Link
                      href={item.href}
                      className={cx(styles.link)}
                      autoFocus={shell.panel && item === first}
                      {...(shell.panel ? { onPress: shell.close } : {})}
                      {...mark(item)}
                    >
                      <Icon name={item.icon} />
                      <span className={styles.label}>{item.label}</span>
                    </Link>
                  );
                  return <li key={item.id}>{shell.collapsed ? <Tooltip content={item.label} placement="end">{link}</Tooltip> : link}</li>;
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
