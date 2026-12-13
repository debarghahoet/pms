// What the shell shares with the navigation and the buttons in its sidebar: whether it is the floating pill (closed), whether
// they sit in the narrow screen's panel, whether this copy is the one leaving while the sidebar opens or closes, and how to
// close the panel. A context, so RoleNav (passed to the shell as an element)
// and the app's own sidebar buttons read it without the shell cloning them. Plain code (a hook, no component) here.
import { createContext, useContext, useEffect, useState } from 'react';

/** Where a person menu (or any control the app puts in the shell) is drawn: the sidebar's foot, or the top bar's end on a narrow screen. */
export type ShellPlacement = 'sidebar' | 'bar';

/** The narrow screen's button, and the name of the panel it opens. */
export const NAV_MENU = { button: 'Menu', list: 'Main menu' } as const;

/** The letters the mark shows, in the pill and in the open sidebar's brand link. */
export const MARK_TEXT = 'PMS';

/**
 * The sidebar's two buttons, by state (ui-standards 3.7c): in the pill the mark itself is "Open sidebar" (a click opens the full
 * sidebar, never a hover); in the open sidebar a "Close sidebar" icon button sits at the end of the mark's row. `open` and `close`
 * are the tooltips and the close button's name. The open button shows the mark's letters, so its accessible name starts with them
 * (`openName`, WCAG 2.5.3 label in name; axe `label-content-name-mismatch`): speech input can say the word it sees.
 */
export const SIDEBAR_BUTTON = { open: 'Open sidebar', openName: `${MARK_TEXT}, open sidebar`, close: 'Close sidebar' } as const;

/** The panel's close button. */
export const PANEL_CLOSE = 'Close menu';

/**
 * Where the person's choice of an open sidebar is remembered. The key and its values are the ones the app has always used, so
 * everyone keeps their choice: `0` is open, nothing stored (or the older `1`) is the closed pill, the default.
 */
export const NAV_STORAGE_KEY = 'pms.nav.collapsed';

/** The width from which the sidebar is fixed beside the page: 09's wide breakpoint, the one the stylesheet switches on. */
export const WIDE_QUERY = '(min-width: 1024px)';

export interface ShellState {
  /** The sidebar is the floating pill, with nothing but round icon buttons showing. Only ever true from 1024 px; the open sidebar and the narrow screen's panel always have their words. */
  readonly collapsed: boolean;
  /** The sidebar is the narrow screen's panel. */
  readonly panel: boolean;
  /** This copy is leaving while the sidebar opens or closes (it is inert and hidden from assistive tech): it carries no tour markers, so the one that arrives is the only one. */
  readonly exiting: boolean;
  /** Closes the panel (a link was followed). A no-op in the fixed sidebar. */
  readonly close: () => void;
}

const FIXED: ShellState = { collapsed: false, panel: false, exiting: false, close: () => {} };

export const ShellContext = createContext<ShellState>(FIXED);

/** For the navigation and the sidebar's buttons: the shell's state, or the open, fixed sidebar outside a shell. */
export function useShell(): ShellState {
  return useContext(ShellContext);
}

/** The remembered choice (open), read once at the shell's first render so the page paints in its final shape. Storage may be blocked: then the closed pill. */
export function readOpen(): boolean {
  try {
    return window.localStorage.getItem(NAV_STORAGE_KEY) === '0';
  } catch {
    return false;
  }
}

export function writeOpen(open: boolean): void {
  try {
    if (open) window.localStorage.setItem(NAV_STORAGE_KEY, '0');
    else window.localStorage.removeItem(NAV_STORAGE_KEY);
  } catch {
    // the choice is kept for this visit only
  }
}

/** Whether the window is at least 1024 px wide, kept current. Where the browser can't say, it is wide. Read at first render, so nothing changes after paint. */
export function useWide(): boolean {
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
