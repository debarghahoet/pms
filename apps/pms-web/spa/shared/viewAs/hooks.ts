// What a screen needs to know about view-as (docs/dev/workspace-ui.md): is this a view-only look at someone else's
// workspace, and how to hide or disable a write while it is. Reads the session the shell bootstrapped.
import type { Session, ViewingAs } from '@pms/contracts/api';
import { useWorkspace } from '../workspace.ts';
import { VIEW_ONLY_REASON_ID } from './copy.ts';

export { VIEW_ONLY_REASON_ID };

/** The admin behind this page, or null when nobody is viewing as someone. */
export function viewingAsOf(session: Pick<Session, 'viewingAs'>): ViewingAs | null {
  return session.viewingAs ?? null;
}

/** The hook: `viewingAs` from the session. Non-null means the whole page is the viewed person's, view only. */
export function useViewingAs(): ViewingAs | null {
  return viewingAsOf(useWorkspace().session);
}

/**
 * True while an admin views as someone: the server refuses every write, so a screen hides or disables its write
 * actions rather than offer one that can only fail. Disable with a reason (`viewOnlyProps`); hide only what makes no
 * sense to show at all (an admin's own settings, for instance).
 *
 *   const viewOnly = useViewOnly();
 *   <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={create}>New objective</Button>
 */
export function useViewOnly(): boolean {
  return useViewingAs() !== null;
}

/**
 * Props for a kit `Button` that writes: while view-only the button is disabled and points at the banner's visible
 * "view only", so a keyboard or screen-reader user hears why. Spread it; it is empty when the page is not view-only.
 */
export function viewOnlyProps(viewOnly: boolean): { disabledReasonId?: string } {
  return viewOnly ? { disabledReasonId: VIEW_ONLY_REASON_ID } : {};
}
