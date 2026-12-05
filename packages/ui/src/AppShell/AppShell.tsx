import { type ReactElement, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-aria-components';
import { cx } from '../cx.ts';
import styles from './AppShell.module.css';

type Variant =
  /** Sign-in and outcome pages: "PMS" and Help only (12 CMP-64). */
  | { variant: 'minimal'; nav?: never; search?: never; person?: never }
  /** Every signed-in screen. */
  | {
      variant: 'signed-in';
      /** RoleNav (CMP-65). */
      nav: ReactNode;
      /** TODO(AG-09 CMP-66): GlobalSearch, between the navigation and Help (11 §8.2). */
      search?: ReactNode;
      /** TODO(AG-09 CMP-14): the person menu: name, roles held with their end dates, "Sign out" (09 §3.1). */
      person?: ReactNode;
    };

export type AppShellProps = Variant & {
  /** Where "PMS" goes: My tasks (12 CMP-64). */
  homeHref: string;
  /** TODO(AG-09 CMP-14): Help, top right on every variant: guides, "Who sees what", HR support (09 §3.1). */
  help?: ReactNode;
  /**
   * Banners under the header (CMP-37), decided at route render from the URL and the session, so they are in
   * the page's first paint and never come or go while it is open (11 §11.7 rule 1, LS-5).
   */
  banners?: ReactNode;
  /**
   * The bottom notice bar's one notice (paused, read-only or network), keyed by its kind so a new notice is a new
   * element (11 §11.7 rules 2, 4 and 5). The shell measures it, and `<main>` gains its height as end padding.
   */
  notice?: ReactNode;
  /** The page. The pending state passes none: a header-shaped skeleton (12 CMP-64 states). */
  children?: ReactNode;
};

export const SKIP_LINK_TEXT = 'Skip to main content';
/** The skip link's target: the page's one `<main>`. */
export const MAIN_ID = 'main';
/** Custom properties the shell writes on the root element, in px, for `scroll-padding` and `<main>`'s end padding. */
export const HEADER_SIZE_PROPERTY = '--header-size';
export const DOCK_SIZE_PROPERTY = '--dock-size';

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

/**
 * CMP-64: the page frame around every route. The skip link, a sticky header of fixed geometry, the banners under
 * it, the one `<main>`, and the bottom notice bar, which sits outside the flow, so nothing in flow follows `<main>`
 * (11 §11.4 rules 2 and 3). The print variant waits for CMP-70 (skipped in wave 2).
 */
export function AppShell(props: AppShellProps): ReactElement {
  const { variant, homeHref, nav, search, person, help, banners, notice, children } = props;
  const header = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);

  useBlockSizeProperty(HEADER_SIZE_PROPERTY, () => header.current, header);
  // The notice positions itself or sits in the fixed dock; either way its own box is what covers the page.
  useBlockSizeProperty(DOCK_SIZE_PROPERTY, () => dock.current?.firstElementChild, notice);

  return (
    <div className={styles.root} data-component="app-shell" data-variant={variant}>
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
      <header ref={header} className={styles.header}>
        <div className={styles.bar}>
          <Link href={homeHref} className={cx(styles.home)}>
            PMS
          </Link>
          {nav}
          {search}
          {help || person ? (
            <div className={styles.end}>
              {help}
              {person}
            </div>
          ) : null}
        </div>
      </header>
      {banners ? <div className={styles.banners}>{banners}</div> : null}
      <main ref={main} id={MAIN_ID} tabIndex={-1} className={styles.main}>
        <div className={styles.content}>{children}</div>
      </main>
      <div ref={dock} className={styles.dock} data-part="notice-bar">
        {notice}
      </div>
    </div>
  );
}
