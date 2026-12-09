// Admin view-as in the browser (API-347, API-348; docs/dev/workspace-ui.md). The shell imports `viewAsBanner` from
// './ViewAsBanner.tsx' directly (this index reaches the shell back through the workspace hook); everything else comes
// from here.
export { VIEW_AS } from './copy.ts';
export { useViewingAs, useViewOnly, VIEW_ONLY_REASON_ID, viewingAsOf, viewOnlyProps } from './hooks.ts';
export { isViewingAs } from './session.ts';
export { viewAsNavigation } from './navigation.ts';
export { minutesLeft, viewAsBanner } from './ViewAsBanner.tsx';
export { ViewAsButton, type ViewAsButtonProps } from './ViewAsButton.tsx';
