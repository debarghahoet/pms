// Who is viewing as whom, read from the session alone. No import of the workspace context, so the shell and the tours
// can use it without a cycle (docs/dev/workspace-ui.md, "View-only mode").
import type { Session, ViewingAs } from '@pms/contracts/api';

/** The admin behind this page, or null when nobody is viewing as someone. */
export function viewingAsOf(session: Pick<Session, 'viewingAs'>): ViewingAs | null {
  return session.viewingAs ?? null;
}

/** Whether the session says an admin is viewing as someone (API-347): the whole page is the viewed person's, view only. */
export function isViewingAs(session: Pick<Session, 'viewingAs'>): boolean {
  return viewingAsOf(session) !== null;
}
