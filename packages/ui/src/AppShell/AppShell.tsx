import { type ReactElement, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { BannerStack } from '../Banner/Banner.tsx';
import { NoticeBar } from '../Banner/Notice.tsx';
import { useBlockSizeProperty } from '../blockSize.ts';
import { cx } from '../cx.ts';
import styles from './AppShell.module.css';
import { SidebarBody } from './SidebarBody.tsx';
import { NAV_MENU, ShellContext, type ShellPlacement, type ShellState, readCollapsed, useWide, writeCollapsed } from './shell.ts';
import { TopBar } from './TopBar.tsx';

type Variant =
  /** Sign-in and outcome pages: "PMS" and Help only (12 CMP-64). */
  | { variant: 'minimal'; nav?: never; section?: never; status?: never; tour?: never; search?: never; person?: never }
  /** The signed-in frame while the session loads: the sidebar's and the top bar's shape, with nothing in them yet. */
  | { variant: 'pending'; nav?: never; section?: never; status?: never; tour?: never; search?: never; person?: never }
  /** Every signed-in screen. */
  | {
      variant: 'signed-in';
      /** RoleNav (CMP-65): the sidebar's navigation, in groups. A fixed sidebar from 1024 px; below it a panel that slides in over the page. */
      nav: ReactNode;
      /** The current section's name, at the top bar's start: the navigation item the page belongs to. Not a heading. */
      section?: string;
      /** The top bar's state chip, before Help: viewing as someone. */
      status?: ReactNode;
      /** The sidebar's "Take the tour" row (a SidebarItem), above the collapse control, so it is in the foot's first paint. */
      tour?: ReactNode;
      /** TODO(AG-09 CMP-66): GlobalSearch, between the section's name and Help (11 §8.2). */
      search?: ReactNode;
      /**
       * The person menu, asked for once where it shows: `sidebar` (the foot of the fixed sidebar, from 1024 px) or `bar`
       * (the avatar at the top bar's end below it). Only one of them is in the page at a time.
       */
      person?: (placement: ShellPlacement) => ReactNode;
    };

export type AppShellProps = Variant & {
  /** Where "PMS" goes: the app's home (12 CMP-64). */
  homeHref: string;
  /** The top bar's Help, at its end on every variant: the tours, and where help lives (09 §3.1). */
  help?: ReactNode;
  /**
   * Banners across the top of the content column: `Banner` elements, or a Fragment of them (CMP-37), decided at route
   * render from the URL and the session, so they are in the page's first paint and never come or go while it is open
   * (11 §11.7 rule 1, LS-5). The shell stacks them in a BannerStack, which orders and limits them.
   */
  banners?: ReactNode;
  /**
   * The bottom notice bar's notices: `Notice` elements (CMP-37; paused, read-only, network). The shell renders the
   * NoticeBar once, so its live regions are there before a notice arrives; it shows the most urgent, measures itself
   * into `--dock-size`, and `<main>` gains that as end padding (11 §11.7 rules 2, 4, 5 and 6). It spans the content
   * column, never the sidebar (`--layout-sidebar-size`).
   */
  notice?: ReactNode;
  /** The page. The pending state passes none: the frame's shape (12 CMP-64 states). */
  children?: ReactNode;
};

export const SKIP_LINK_TEXT = 'Skip to main content';
/** The skip link's target: the page's one `<main>`. */
export const MAIN_ID = 'main';
/** The custom property the shell writes on the root element, in px, for `scroll-padding` (NoticeBar writes `--dock-size`). */
export const HEADER_SIZE_PROPERTY = '--header-size';

/**
 * CMP-64: the page frame around every route. A dashboard: from 1024 px a fixed sidebar (the mark, the navigation in
 * groups, the tour, the collapse control, the person) beside a content column (banners, a slim sticky top bar, the one
 * `<main>` on a tinted canvas). Below 1024 px the sidebar is a panel that slides in from the start edge over a scrim,
 * opened by the top bar's Menu button. The notice bar and a form's fixed action bar span the content column only: the
 * shell writes the sidebar's width as `--layout-sidebar-size`, in CSS, from its collapsed state, so the first paint is
 * already in its final shape. The print variant waits for CMP-70 (skipped in wave 2).
 */
export function AppShell(props: AppShellProps): ReactElement {
  const { variant, homeHref, nav, section, status, tour, search, person, help, banners, notice, children } = props;
  const header = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const framed = variant !== 'minimal';

  const wide = useWide();
  // read once, at the first render: the shell mounts after the session has loaded, so the first paint is the remembered shape
  const [remembered, setRemembered] = useState(readCollapsed);
  const [open, setOpen] = useState(false);
  const collapsed = framed && wide && remembered;
  // a window widened past the breakpoint takes the panel with it
  useEffect(() => {
    if (wide) setOpen(false);
  }, [wide]);

  useBlockSizeProperty(HEADER_SIZE_PROPERTY, () => header.current, header);

  const toggle = (): void => {
    setRemembered(!remembered);
    writeCollapsed(!remembered);
  };
  const fixed = useMemo<ShellState>(() => ({ collapsed, panel: false, close: () => {} }), [collapsed]);
  const panel = useMemo<ShellState>(() => ({ collapsed: false, panel: true, close: () => setOpen(false) }), []);

  const body = (placement: 'sidebar' | 'panel'): ReactElement => (
    <SidebarBody
      placement={placement}
      pending={variant === 'pending'}
      homeHref={homeHref}
      nav={nav}
      section={section}
      tour={tour}
      person={person}
      collapsed={collapsed}
      onToggleCollapsed={toggle}
      onClosePanel={() => setOpen(false)}
    />
  );

  return (
    <div className={styles.root} data-component="app-shell" data-variant={variant} data-nav={collapsed ? 'collapsed' : 'expanded'}>
      {/* the first stop on every page; it focuses <main> itself, so no #main lands in the URL or the history */}
      <a
        className={styles.skip}
        href={`#${MAIN_ID}`}
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        {SKIP_LINK_TEXT}
      </a>
      {framed && wide ? (
        <ShellContext value={fixed}>
          <div className={styles.sidebar} data-component="sidebar" data-collapsed={collapsed ? 'true' : 'false'}>
            {body('sidebar')}
          </div>
        </ShellContext>
      ) : null}
      <div className={styles.column}>
        <BannerStack>{banners}</BannerStack>
        <TopBar
          ref={header}
          variant={variant}
          wide={wide}
          menuOpen={open}
          onOpenMenu={() => setOpen(true)}
          homeHref={homeHref}
          section={section}
          search={search}
          status={status}
          help={help}
          person={person}
        />
        <main ref={main} id={MAIN_ID} tabIndex={-1} className={styles.main}>
          <div className={styles.content}>{children}</div>
        </main>
      </div>
      <NoticeBar>{notice}</NoticeBar>
      {variant === 'signed-in' && !wide ? (
        <ShellContext value={panel}>
          <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className={cx(styles.scrim)}>
            <Modal className={cx(styles.panel)}>
              <Dialog aria-label={NAV_MENU.list} className={cx(styles.surface)} data-component="sidebar-panel">
                {body('panel')}
              </Dialog>
            </Modal>
          </ModalOverlay>
        </ShellContext>
      ) : null}
    </div>
  );
}
