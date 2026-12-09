// The parts of the goals page that load on their own, after the page: the two drawers (a goal's details and the new-goal form),
// the approvals section (managers only) and the alignment tree (a secondary tab). Each is
// its own chunk, so the first screen carries only the list. `preloadOverlays` fetches the drawers once the page is up, so the
// first press on a row opens one at once. (The forms inside a goal's drawer load from ./detail/lazyForm.ts, which the drawer
// itself imports.)
import { lazy } from 'react';

const loadObjectiveDrawer = () => import('./detail/ObjectiveDrawer.tsx');
const loadCreateDrawer = () => import('./forms/CreateDrawer.tsx');

export const ObjectiveDrawer = lazy(() => loadObjectiveDrawer().then((module) => ({ default: module.ObjectiveDrawer })));
export const CreateDrawer = lazy(() => loadCreateDrawer().then((module) => ({ default: module.CreateDrawer })));
export const Approvals = lazy(() => import('./list/Approvals.tsx').then((module) => ({ default: module.Approvals })));
export const AlignmentTree = lazy(() => import('./list/AlignmentTree.tsx').then((module) => ({ default: module.AlignmentTree })));

/** Fetches both drawers' code. Safe to call twice: the module loader caches. */
export function preloadOverlays(): void {
  void loadObjectiveDrawer();
  void loadCreateDrawer();
}
