// What the shell shares with the navigation and the buttons in its sidebar: whether the rail is collapsed, whether they
// sit in the narrow screen's panel, and how to close that panel. A context, so RoleNav (passed to the shell as an element)
// and the app's own sidebar buttons read it without the shell cloning them. Plain code: no component here.
import { createContext, useContext } from 'react';

/** The narrow screen's button, and the name of the panel it opens. */
export const NAV_MENU = { button: 'Menu', list: 'Main menu' } as const;

/** Where the person's choice of a collapsed sidebar is remembered. */
export const NAV_STORAGE_KEY = 'pms.nav.collapsed';

/** The width from which the sidebar is fixed beside the page: 09's wide breakpoint, the one the stylesheet switches on. */
export const WIDE_QUERY = '(min-width: 1024px)';

export interface ShellState {
  /** The sidebar is an icon rail. Only ever true from 1024 px; the panel on a narrow screen always has its words. */
  readonly collapsed: boolean;
  /** The sidebar is the narrow screen's panel. */
  readonly panel: boolean;
  /** Closes the panel (a link was followed). A no-op in the fixed sidebar. */
  readonly close: () => void;
}

const FIXED: ShellState = { collapsed: false, panel: false, close: () => {} };

export const ShellContext = createContext<ShellState>(FIXED);

/** For the navigation and the sidebar's buttons: the shell's state, or the expanded, fixed sidebar outside a shell. */
export function useShell(): ShellState {
  return useContext(ShellContext);
}

/** The remembered choice, read once at the shell's first render so the page paints in its final shape. Storage may be blocked. */
export function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(NAV_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) window.localStorage.setItem(NAV_STORAGE_KEY, '1');
    else window.localStorage.removeItem(NAV_STORAGE_KEY);
  } catch {
    // the choice is kept for this visit only
  }
}
