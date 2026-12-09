// The forms inside a goal's drawer (edit, key result, update, return) as a chunk of their own: the drawer shows the details
// first, and `preloadDrawerForms` fetches the forms once a goal is up, so the first press on Edit finds its code ready.
import { lazy } from 'react';

const loadDrawerForm = () => import('./DrawerForm.tsx');

export const DrawerForm = lazy(() => loadDrawerForm().then((module) => ({ default: module.DrawerForm })));

/** Fetches the forms' code. Safe to call twice: the module loader caches. */
export function preloadDrawerForms(): void {
  void loadDrawerForm();
}
