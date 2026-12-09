// What the shell shares with the navigation and the buttons in its sidebar: whether it is the icon rail, whether it is
// the rail opened over the page by hover or focus (the overlay), whether they sit in the narrow screen's panel, and how
// to close that panel or the overlay. A context, so RoleNav (passed to the shell as an element)
// and the app's own sidebar buttons read it without the shell cloning them. Plain code (a hook, no component) here.
import { createContext, useContext, useEffect, useState } from 'react';

/** Where a person menu (or any control the app puts in the shell) is drawn: the sidebar's foot, or the top bar's end on a narrow screen. */
export type ShellPlacement = 'sidebar' | 'bar';

/** The narrow screen's button, and the name of the panel it opens. */
export const NAV_MENU = { button: 'Menu', list: 'Main menu' } as const;

/**
 * The pin button's words, by state: `expand` while the sidebar is the icon rail (it pins the full sidebar open),
 * `collapse` while it is pinned open (it goes back to icons). It is an icon button beside the product mark; these words are its
 * accessible name and its tooltip.
 */
export const SIDEBAR_TOGGLE = { collapse: 'Unpin menu', expand: 'Pin menu' } as const;

/** The wait before the icon rail opens over the page, in ms: a pointer passing across it opens nothing. */
export const PEEK_OPEN_DELAY = 150;
/** The wait before the opened rail closes, in ms: a pointer that slips off its edge and back keeps it open. */
export const PEEK_CLOSE_DELAY = 250;
/** The panel's close button. */
export const PANEL_CLOSE = 'Close menu';

/**
 * Where the person's choice of a pinned sidebar is remembered. The key keeps its old name, so a visit that left the rail
 * ('1') still opens as the rail; `0` is the new value, for pinned open. Nothing stored is the icon rail, the default.
 */
export const NAV_STORAGE_KEY = 'pms.nav.collapsed';

/** The width from which the sidebar is fixed beside the page: 09's wide breakpoint, the one the stylesheet switches on. */
export const WIDE_QUERY = '(min-width: 1024px)';

export interface ShellState {
  /** The sidebar is an icon rail, with nothing but icons showing. Only ever true from 1024 px; the panel on a narrow screen always has its words. */
  readonly collapsed: boolean;
  /** The icon rail is open over the page (hover or keyboard focus): the items show their words, and the page does not move. Never with `collapsed`. */
  readonly overlay: boolean;
  /** The sidebar is the narrow screen's panel. */
  readonly panel: boolean;
  /** Closes the panel, or the overlay (a link was followed). A no-op in the pinned sidebar. */
  readonly close: () => void;
}

const FIXED: ShellState = { collapsed: false, overlay: false, panel: false, close: () => {} };

export const ShellContext = createContext<ShellState>(FIXED);

/** For the navigation and the sidebar's buttons: the shell's state, or the expanded, fixed sidebar outside a shell. */
export function useShell(): ShellState {
  return useContext(ShellContext);
}

/** The remembered choice (pinned open), read once at the shell's first render so the page paints in its final shape. Storage may be blocked: then the icon rail. */
export function readPinned(): boolean {
  try {
    return window.localStorage.getItem(NAV_STORAGE_KEY) === '0';
  } catch {
    return false;
  }
}

export function writePinned(pinned: boolean): void {
  try {
    if (pinned) window.localStorage.setItem(NAV_STORAGE_KEY, '0');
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
