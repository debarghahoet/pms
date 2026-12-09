import { type ReactElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, Link, Menu, MenuItem, MenuTrigger, VisuallyHidden } from 'react-aria-components';
import { NAV_MENU, useShell } from '../AppShell/shell.ts';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import menuStyles from '../Menu/Menu.module.css';
import { Popover } from '../Popover/Popover.tsx';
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

/**
 * One item that holds a short list of links (Admin): a flyout from its icon in the rail, an expandable group of its links
 * where the words show. It is a button; it never navigates itself.
 */
export interface RoleNavMenu {
  id: string;
  label: string;
  icon: IconName;
  /** The links under it. Short: no more than 7 (a menu holds no more choices than that). */
  items: readonly RoleNavItem[];
  /** A guided tour's landmark on the button. */
  tour?: string;
}

export interface RoleNavGroup {
  id: string;
  /** The small heading above the group's items. */
  label: string;
  items: readonly (RoleNavItem | RoleNavMenu)[];
}

export interface RoleNavProps {
  /** The groups the person may use, already filtered by what the session gives, in their fixed order. Empty groups are left out by the caller. */
  groups: readonly RoleNavGroup[];
  /**
   * The item holding the current page: `page` when it is the item's own page, `section` when it is another
   * page of the item's section (`/goals/<id>` under Goals). Absent on pages outside every section. It may name a link
   * inside a menu: that menu is then open, and drawn as holding the current page.
   */
  current?: { id: string; at: 'page' | 'section' } | undefined;
}

export { NAV_MENU };

const isMenu = (item: RoleNavItem | RoleNavMenu): item is RoleNavMenu => 'items' in item;

/**
 * CMP-65: the sidebar's navigation, in groups under small headings, each item an icon and a label. Links navigate
 * through the app's RouterProvider. It reads the shell's state: in the icon rail every item is a compact square
 * holding only its icon (the label is the link's `aria-label`, the group's heading stays in the page for assistive tech
 * and is drawn as a hairline) and gets a tooltip beside it; in the rail opened over the page, or pinned open, the words
 * show and there are no tooltips; in the narrow screen's panel the current item takes focus and following a link closes
 * the panel. There is one `<nav>`, and it holds only the links. A menu item (Admin) is a flyout in the rail and an
 * expandable group where the words show.
 */
export function RoleNav({ groups, current }: RoleNavProps): ReactElement {
  const shell = useShell();
  const prefix = useId();
  const rail = shell.collapsed;

  const mark = (item: RoleNavItem): { 'aria-current'?: 'page' | 'true' } => {
    const at = current?.id === item.id ? current.at : undefined;
    return at ? { 'aria-current': at === 'page' ? 'page' : 'true' } : {};
  };
  // in the panel, focus lands on where the person is, or on the first link
  const all = groups.flatMap((group) => group.items.flatMap((item) => (isMenu(item) ? item.items : [item])));
  const first = all.find((item) => item.id === current?.id) ?? all[0];
  // the items are as tall as the rail's squares while the rail is open over the page, so no icon moves as it opens
  const compact = rail || shell.overlay;
  // the words come in by opacity as the rail opens over the page (motion.css), and not when the sidebar is pinned open or loads that way
  const fade = shell.overlay ? ({ 'data-motion': 'fade' } as const) : {};

  const link = (item: RoleNavItem, nested = false): ReactElement => (
    <Link
      href={item.href}
      className={cx(styles.link)}
      data-collapsed={rail ? 'true' : 'false'}
      data-compact={compact ? 'true' : 'false'}
      data-nested={nested ? 'true' : undefined}
      {...(rail ? { 'aria-label': item.label } : {})}
      autoFocus={shell.panel && item === first}
      {...(shell.panel || shell.overlay ? { onPress: shell.close } : {})}
      {...mark(item)}
    >
      {nested ? null : <Icon name={item.icon} />}
      {rail ? null : (
        <span className={styles.label} {...fade}>
          {item.label}
        </span>
      )}
    </Link>
  );

  return (
    <nav aria-label="Main" className={styles.root} data-component="role-nav" data-variant="primary" data-collapsed={rail ? 'true' : 'false'}>
      {/* role="list": Safari drops a list's semantics when its markers are removed */}
      <ul className={styles.groups} role="list">
        {groups.map((group) => {
          const headingId = `${prefix}-${group.id}`;
          return (
            <li key={group.id} className={styles.group}>
              <p id={headingId} className={styles.heading}>
                {rail ? (
                  <VisuallyHidden elementType="span">{group.label}</VisuallyHidden>
                ) : (
                  <span className={styles.headingText} {...fade}>
                    {group.label}
                  </span>
                )}
              </p>
              <ul className={styles.items} role="list" aria-labelledby={headingId}>
                {group.items.map((item) =>
                  isMenu(item) ? (
                    <li key={item.id}>
                      <NavMenu item={item} rail={rail} compact={compact} currentId={current?.id} renderLink={link} fade={fade} />
                    </li>
                  ) : (
                    <li key={item.id}>
                      {/* the fixed sidebar's links are always inside their tooltip, switched off while the words show: opening the
                          rail over the page remounts no link. The panel has none, and its current link takes focus as it opens. */}
                      {shell.panel ? (
                        link(item)
                      ) : (
                        <Tooltip content={item.label} placement="end" disabled={!rail}>
                          {link(item)}
                        </Tooltip>
                      )}
                    </li>
                  ),
                )}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

interface NavMenuProps {
  item: RoleNavMenu;
  rail: boolean;
  compact: boolean;
  currentId: string | undefined;
  renderLink: (item: RoleNavItem, nested?: boolean) => ReactElement;
  fade: { 'data-motion'?: 'fade' };
}

/** A menu item: the rail's flyout, or the expandable group of its links. */
function NavMenu({ item, rail, compact, currentId, renderLink, fade }: NavMenuProps): ReactElement {
  const listId = useId();
  const holdsCurrent = item.items.some((link) => link.id === currentId);
  const [open, setOpen] = useState(holdsCurrent);
  const [flyout, setFlyout] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const inGroup = useRef(false);
  // a link of the group that had focus is removed when the rail closes over it: focus goes back to the Admin button, not the page
  useLayoutEffect(() => {
    if (rail && inGroup.current && (document.activeElement === null || document.activeElement === document.body)) button.current?.focus();
    inGroup.current = false;
  }, [rail]);
  // arriving at one of its pages (a link elsewhere, Back) opens it
  useEffect(() => {
    if (holdsCurrent) setOpen(true);
  }, [holdsCurrent]);
  const trigger = {
    className: cx(styles.link),
    'data-collapsed': rail ? 'true' : 'false',
    'data-compact': compact ? 'true' : 'false',
    'data-holds-current': holdsCurrent ? 'true' : undefined,
    'data-tour': item.tour,
  } as const;

  // one button in every state, in the same place in the tree: the rail's flyout and the group's disclosure are modes of it, so
  // opening the rail over the page remounts nothing and a focused Admin button keeps its focus
  return (
    <div className={styles.menu}>
      <MenuTrigger isOpen={rail && flyout} onOpenChange={(next) => setFlyout(rail && next)}>
        <Tooltip content={item.label} placement="end" disabled={!rail}>
          <Button
            ref={button}
            {...trigger}
            {...(rail
              ? { 'aria-label': item.label }
              : { 'aria-haspopup': 'false', 'aria-expanded': open, 'aria-controls': listId, onPress: () => setOpen(!open) })}
          >
            <Icon name={item.icon} />
            {rail ? null : (
              <>
                <span className={styles.label} {...fade}>
                  {item.label}
                </span>
                <span className={styles.disclosure} aria-hidden="true" {...fade}>
                  <Icon name="chevron" size="sm" direction={open ? 'up' : 'down'} />
                </span>
              </>
            )}
          </Button>
        </Tooltip>
        {rail ? (
          <Popover placement="end top" offset={12} className={cx(menuStyles.popover)}>
            <Menu className={cx(menuStyles.menu)} aria-label={item.label} data-component="menu">
              {item.items.map((link) => (
                <MenuItem
                  key={link.id}
                  id={link.id}
                  href={link.href}
                  textValue={link.label}
                  className={cx(menuStyles.item)}
                  render={(dom) => ('href' in dom ? <a {...dom} {...(link.id === currentId ? { 'aria-current': 'page' as const } : {})} /> : <div {...dom} />)}
                >
                  {link.label}
                </MenuItem>
              ))}
            </Menu>
          </Popover>
        ) : null}
      </MenuTrigger>
      {/* the links are in the page only while it is open, so a closed group is not 5 stops in the tab order */}
      {!rail && open ? (
        <ul
          id={listId}
          className={styles.sub}
          role="list"
          aria-label={item.label}
          onFocus={() => {
            inGroup.current = true;
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) inGroup.current = false;
          }}
        >
          {item.items.map((link) => (
            <li key={link.id}>{renderLink(link, true)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
