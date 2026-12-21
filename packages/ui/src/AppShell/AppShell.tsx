import { type ReactElement, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { BannerStack } from '../Banner/Banner.tsx';
import { NoticeBar } from '../Banner/Notice.tsx';
import { useBlockSizeProperty } from '../blockSize.ts';
import { cx } from '../cx.ts';
import { PageScrollbar } from '../PageScrollbar/PageScrollbar.tsx';
import styles from './AppShell.module.css';
import { motionTokenMs } from '../motionMs.ts';
import { PillBody, SidebarBody } from './SidebarBody.tsx';
import { NAV_MENU, ShellContext, type ShellPlacement, type ShellState, readOpen, useWide, writeOpen } from './shell.ts';
import { TopBar } from './TopBar.tsx';

type Variant =
  /** Sign-in and outcome pages: "PMS" and Help only (12 CMP-64). */
  | { variant: 'minimal'; nav?: never; section?: never; status?: never; search?: never; actions?: never; person?: never }
  /**
   * The signed-in frame while the session loads: the sidebar's and the top bar's shape, with nothing in them yet. A product whose signed-in
   * bar holds `actions` passes their stand-ins here too (a `ShellBellStandIn`), so the bar is the same size before and after the session.
   */
  | { variant: 'pending'; nav?: never; section?: never; status?: never; search?: never; actions?: ReactNode; person?: never }
  /** Every signed-in screen. */
  | {
      variant: 'signed-in';
      /** RoleNav (CMP-65): the sidebar's navigation, in groups. From 1024 px a floating pill (closed) or a full-height sidebar (open); below it a panel that slides in over the page. */
      nav: ReactNode;
      /** The current section's name, at the top bar's start: the navigation item the page belongs to. Not a heading. */
      section?: string;
      /** The top bar's state chip, before Help: viewing as someone. */
      status?: ReactNode;
      /** TODO(AG-09 CMP-66): GlobalSearch, between the section's name and Help (11 §8.2). */
      search?: ReactNode;
      /**
       * The top bar's own controls at its end, after the state chip and Help and before the person (the pilot's bell). Given, the bar is
       * drawn on a wide screen too, so the product passes it on every page and never comes and goes (ui-standards 3.9).
       */
      actions?: ReactNode;
      /**
       * The person menu, asked for once where it shows: `sidebar` (the foot of the pill and of the open sidebar, from 1024 px) or `bar`
       * (the avatar at the top bar's end below it). Only one of them is in the page at a time. It also holds the tour and Help,
       * so the sidebar's foot is this one block.
       */
      person?: (placement: ShellPlacement) => ReactNode;
    };

export type AppShellProps = Variant & {
  /** Where "PMS" goes: the app's home (12 CMP-64). */
  homeHref: string;
  /**
   * Help at the top bar's end, for a frame with no person menu to hold it (the minimal frame). The signed-in frame leaves it out:
   * the tour and Help are in the person menu (ui-standards 3.7b). Asked for once, where it shows.
   */
  help?: (placement: ShellPlacement) => ReactNode;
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

/** The two-step states of an opening or closing: `start` is the first frame, painted as it is, and `run` is the frame the transitions head for. */
interface Motion {
  /** Where the sidebar is going. */
  to: 'open' | 'closed';
  step: 'start' | 'run';
}

/** A motion token's duration in ms, read where it is in force (reduced motion makes every one 0, and then nothing moves: the shell cuts). */
function motionMs(token: '--motion-base' | '--motion-slow'): number {
  const ms = motionTokenMs(token);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * CMP-64: the page frame around every route. A dashboard: from 1024 px the sidebar is either a floating pill (closed: the mark,
 * the navigation's icons and the person, 56 wide and as tall as they are, set in from the window's edges) or the full-height
 * sidebar (open: 256 wide, with labels), beside a content column (banners, a slim sticky top bar, the one `<main>` on a tinted
 * canvas). It opens and closes by a click only, never by hover, and the choice is remembered. Opening and closing move by
 * transform and opacity alone: the panel slides in from the start edge while the pill fades out, and the column's new start is set at
 * once and drawn from its old place back to zero (FLIP), so nothing is a layout shift. Below 1024 px the sidebar is a panel that
 * slides in from the start edge over a scrim, opened by the top bar's Menu button. The notice bar and a form's fixed action bar span
 * the content column only: the shell writes the sidebar's size as `--layout-sidebar-size`, in CSS, from its state, so the first paint is
 * already in its final shape. The print variant waits for CMP-70 (skipped in wave 2).
 */
export function AppShell(props: AppShellProps): ReactElement {
  const { variant, homeHref, nav, section, status, search, actions, person, help, banners, notice, children } = props;
  const header = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const framed = variant !== 'minimal';

  const wide = useWide();
  // read once, at the first render: the shell mounts after the session has loaded, so the first paint is the remembered shape
  const [open, setOpen] = useState(readOpen);
  // the narrow screen's panel
  const [menuOpen, setMenuOpen] = useState(false);
  // the fixed sidebar (from 1024 px) is the pill while closed and the full sidebar while open
  const fixedNav = framed && wide;
  const closed = !open;
  const [motion, setMotion] = useState<Motion | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const columnFrom = useRef<number | null>(null);
  const refocus = useRef<'open' | 'close' | null>(null);
  // while one is moving out and the other in, both are in the page: the pill is there while the sidebar opens, the sidebar while the pill returns
  const showPill = fixedNav && (closed || motion?.to === 'open');
  const showPanel = fixedNav && (open || motion?.to === 'closed');
  // a window widened past the breakpoint takes the panel with it
  useEffect(() => {
    if (wide) setMenuOpen(false);
    else setMotion(null);
  }, [wide]);

  /** Opens or closes the fixed sidebar: the choice is written down, the content's new start is set at once, and the two parts move. */
  const change = useCallback((next: boolean): void => {
    writeOpen(next);
    const active = document.activeElement;
    const leaving = next ? pill.current : panel.current;
    if (active !== null && leaving?.contains(active)) refocus.current = next ? 'close' : 'open';
    if (motionMs(next ? '--motion-slow' : '--motion-base') > 0 && column.current) {
      columnFrom.current = column.current.getBoundingClientRect().left;
      setMotion({ to: next ? 'open' : 'closed', step: 'start' });
    } else setMotion(null);
    setOpen(next);
  }, []);

  // FLIP: the column's new place is already laid out; draw it where it was, then let it go to zero (transform only)
  useLayoutEffect(() => {
    const element = column.current;
    if (element === null || columnFrom.current === null) return;
    const delta = columnFrom.current - element.getBoundingClientRect().left;
    columnFrom.current = null;
    if (Math.abs(delta) < 1) return;
    element.style.setProperty('--flip-offset', `${delta}px`);
    element.dataset.flipDirection = open ? 'open' : 'closed';
    element.dataset.flip = 'start';
    void element.offsetWidth; // the first frame is resolved as it is, before the next one is set
    element.dataset.flip = 'run';
  }, [open]);
  // the parts' first frame is painted as it is (hidden or shown), then the frame they head for; they are removed when it is over
  useLayoutEffect(() => {
    if (motion?.step === 'start') {
      void root.current?.offsetWidth;
      setMotion({ to: motion.to, step: 'run' });
    }
  }, [motion]);
  useEffect(() => {
    if (motion?.step !== 'run') return undefined;
    const timer = setTimeout(
      () => {
        setMotion(null);
        const element = column.current;
        if (element === null) return;
        delete element.dataset.flip;
        delete element.dataset.flipDirection;
        element.style.removeProperty('--flip-offset');
      },
      motionMs(motion.to === 'open' ? '--motion-slow' : '--motion-base') + 50,
    );
    return () => clearTimeout(timer);
  }, [motion]);
  // keyboard focus follows the press: from the mark to the close button, and back
  useLayoutEffect(() => {
    if (refocus.current === null) return;
    (refocus.current === 'close' ? closeButton : openButton).current?.focus({ preventScroll: true });
    refocus.current = null;
  }, [open]);

  const partState = (shows: ShellState['collapsed'], exiting: boolean): ShellState => ({ collapsed: shows, panel: false, exiting, close: () => {} });
  const pillExiting = motion?.to === 'open';
  const panelExiting = motion?.to === 'closed';
  const pillState = useMemo(() => partState(true, pillExiting), [pillExiting]);
  const panelState = useMemo(() => partState(false, panelExiting), [panelExiting]);
  const narrow = useMemo<ShellState>(() => ({ collapsed: false, panel: true, exiting: false, close: () => setMenuOpen(false) }), []);
  // `shown` is the part's own end state; while moving, its first frame is the other one
  const phase = (destination: boolean): 'shown' | 'hidden' => (motion === null ? 'shown' : (motion.step === 'start') === destination ? 'hidden' : 'shown');

  const barless = framed && wide && !status && !search && !actions;
  useBlockSizeProperty(HEADER_SIZE_PROPERTY, () => header.current, barless);

  const sidebarBody = (placement: 'sidebar' | 'panel'): ReactElement => (
    <SidebarBody
      placement={placement}
      pending={variant === 'pending'}
      homeHref={homeHref}
      nav={nav}
      section={section}
      person={person}
      onClose={placement === 'sidebar' ? () => change(false) : () => setMenuOpen(false)}
      closeRef={closeButton}
    />
  );

  return (
    <div ref={root} className={styles.root} data-component="app-shell" data-variant={variant} data-nav={fixedNav && closed ? 'collapsed' : 'expanded'} data-moving={motion === null ? 'false' : 'true'}>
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
      {/* the pill first: the panel, later in the page, is over it while the two cross */}
      {showPill ? (
        <ShellContext value={pillState}>
          <div
            ref={pill}
            className={styles.pill}
            data-component="sidebar"
            data-collapsed="true"
            data-phase={phase(motion?.to === 'closed')}
            {...(pillExiting ? { 'aria-hidden': true, inert: true } : {})}
          >
            <PillBody pending={variant === 'pending'} nav={nav} section={section} person={person} onOpen={() => change(true)} openRef={openButton} />
          </div>
        </ShellContext>
      ) : null}
      {showPanel ? (
        <ShellContext value={panelState}>
          <div
            ref={panel}
            className={styles.sidebar}
            data-component="sidebar"
            data-collapsed="false"
            data-phase={phase(motion?.to === 'open')}
            {...(panelExiting ? { 'aria-hidden': true, inert: true } : {})}
          >
            {sidebarBody('sidebar')}
          </div>
        </ShellContext>
      ) : null}
      <div ref={column} className={styles.column}>
        <BannerStack>{banners}</BannerStack>
        {/* on a wide screen the bar is only for what has nowhere else to go: the state chip (viewing as someone), and search; Help
            is in the sidebar's foot and the section is the page's own header, so an empty bar costs no 56 px; a product that has `actions`
            (the pilot's bell) always has the bar, so it is there from the first paint */}
        {barless ? null : (
        <TopBar
          ref={header}
          variant={variant}
          wide={wide}
          menuOpen={menuOpen}
          onOpenMenu={() => setMenuOpen(true)}
          homeHref={homeHref}
          section={section}
          search={search}
          status={status}
          actions={actions}
          help={framed && wide ? null : help?.('bar')}
          person={person}
        />
        )}
        <main ref={main} id={MAIN_ID} tabIndex={-1} className={styles.main}>
          <div className={styles.content}>{children}</div>
        </main>
      </div>
      <NoticeBar>{notice}</NoticeBar>
      {variant === 'signed-in' && !wide ? (
        <ShellContext value={narrow}>
          <ModalOverlay isOpen={menuOpen} onOpenChange={setMenuOpen} isDismissable className={cx(styles.scrim)}>
            <Modal className={cx(styles.panel)}>
              <Dialog aria-label={NAV_MENU.list} className={cx(styles.surface)} data-component="sidebar-panel">
                {sidebarBody('panel')}
              </Dialog>
            </Modal>
          </ModalOverlay>
        </ShellContext>
      ) : null}
      {/* the page's own scrollbar: the ScrollArea's thumb for the document, on every variant (signed in, pending, sign-in and outcome pages) */}
      <PageScrollbar />
    </div>
  );
}
