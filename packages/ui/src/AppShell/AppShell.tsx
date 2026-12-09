import { type ReactElement, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button as AriaButton, Dialog, Link, Modal, ModalOverlay } from 'react-aria-components';
import { BannerStack, NoticeBar } from '../Banner/Banner.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { SidebarItem } from '../RoleNav/SidebarItem.tsx';
import styles from './AppShell.module.css';
import { NAV_MENU, ShellContext, type ShellState, WIDE_QUERY, readCollapsed, writeCollapsed } from './shell.ts';

/** Where a person menu (or any control the app puts in the shell) is drawn: the sidebar's foot, or the top bar's end on a narrow screen. */
export type ShellPlacement = 'sidebar' | 'bar';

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

/** The collapse control's words, by state. */
export const SIDEBAR_TOGGLE = { collapse: 'Collapse menu', expand: 'Expand menu' } as const;
/** The panel's close button. */
export const PANEL_CLOSE = 'Close menu';
/** The brand's second word, beside the "PMS" mark; hidden in the rail. */
const BRAND_NAME = 'Performance';

export const SKIP_LINK_TEXT = 'Skip to main content';
/** The skip link's target: the page's one `<main>`. */
export const MAIN_ID = 'main';
/** The custom property the shell writes on the root element, in px, for `scroll-padding` (NoticeBar writes `--dock-size`). */
export const HEADER_SIZE_PROPERTY = '--header-size';

/**
 * Writes an element's border-box block size to a custom property on the root element, and keeps it current with a
 * ResizeObserver (11 §11.7 rule 6). It is set through the CSSOM, which a CSP without 'unsafe-inline' allows.
 * `key` re-targets it; with no element the size is 0.
 */
function useBlockSizeProperty(property: string, target: () => Element | null | undefined, key: unknown): void {
  const shell = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = target();
    const root = (element ?? document.body).ownerDocument.documentElement;
    shell.current = root;
    const write = (): void => {
      root.style.setProperty(property, `${element ? element.getBoundingClientRect().height : 0}px`);
    };
    write();
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(write);
    observer.observe(element);
    return () => observer.disconnect();
  }, [key, property]); // `key` stands for the target, which is read from a ref
  // Once, on unmount: the next shell measures its own.
  useLayoutEffect(
    () => () => {
      shell.current?.style.removeProperty(property);
    },
    [property],
  );
}

/** Whether the window is at least 1024 px wide, kept current. Where the browser can't say, it is wide. Read at first render, so nothing changes after paint. */
function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window.matchMedia !== 'function' || window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const sync = (): void => setWide(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return wide;
}

/** The brand: the "PMS" mark and, with room, the product's word. The link's name is "PMS" alone; the word is decoration. */
function Brand({ homeHref, onPress }: { homeHref: string; onPress?: (() => void) | undefined }): ReactElement {
  return (
    <Link href={homeHref} className={cx(styles.brand)} {...(onPress ? { onPress } : {})}>
      <span className={styles.mark}>PMS</span>
      <span className={styles.brandName} aria-hidden="true">
        {BRAND_NAME}
      </span>
    </Link>
  );
}

/** Stand-ins for the sidebar's rows while the session loads: the same rows in the same places the real ones take. */
function PendingRows(): ReactElement {
  return (
    <div className={styles.pendingRows} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
        <span key={row} className={styles.pendingRow} />
      ))}
    </div>
  );
}

/** The navigation's scroll area: when the window is too short for every item, the current item is brought into view as the page changes. */
function NavScroll({ watch, children }: { watch: unknown; children: ReactNode }): ReactElement {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    area.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [watch]);
  return (
    <div ref={area} className={styles.scroll}>
      {children}
    </div>
  );
}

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
    <div className={styles.body}>
      <div className={styles.brandRow}>
        <Brand homeHref={homeHref} onPress={placement === 'panel' ? () => setOpen(false) : undefined} />
        {placement === 'panel' ? (
          <AriaButton slot="close" aria-label={PANEL_CLOSE} className={cx(styles.iconButton)}>
            <Icon name="cross" />
          </AriaButton>
        ) : null}
      </div>
      <NavScroll watch={section}>{variant === 'pending' ? <PendingRows /> : nav}</NavScroll>
      {variant === 'pending' ? null : (
        <div className={styles.footer}>
          {/* the row is held whether or not a tour can start yet (the tours are known a moment after the page), so the foot never changes height */}
          {tour === undefined ? null : <div className={styles.tourSlot}>{tour}</div>}
          {placement === 'sidebar' ? (
            <SidebarItem
              label={collapsed ? SIDEBAR_TOGGLE.expand : SIDEBAR_TOGGLE.collapse}
              icon={collapsed ? 'expand' : 'collapse'}
              aria-expanded={!collapsed}
              onPress={toggle}
            />
          ) : null}
          {placement === 'sidebar' ? person?.('sidebar') : null}
        </div>
      )}
    </div>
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
        <header ref={header} className={styles.topbar}>
          <div className={styles.bar}>
            {!framed ? <Brand homeHref={homeHref} /> : null}
            {framed && !wide ? (
              variant === 'pending' ? (
                <span className={styles.pendingButton} aria-hidden="true" />
              ) : (
                <AriaButton
                  className={cx(styles.iconButton)}
                  aria-label={NAV_MENU.button}
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  data-tour="shell.menu"
                  onPress={() => setOpen(true)}
                >
                  <Icon name="menu" />
                </AriaButton>
              )
            ) : null}
            {framed ? <p className={styles.section}>{section}</p> : null}
            {search}
            {help || status || person ? (
              <div className={styles.end}>
                {status}
                {help}
                {!wide ? person?.('bar') : null}
              </div>
            ) : null}
          </div>
        </header>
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
