// The parts of the people page that load on their own, after the page. The first screen is the directory, so everything
// an admin alone uses is its own chunk: the admin table, the departments (a tab and its dialog), the add and edit
// drawers, and the file of people with its parser. The person's details drawer is every visitor's, but it is behind a
// press, so it too is its own chunk. `preloadPerson` and `preloadAdmin` fetch them once the page is up, so the first
// press on a row or a button opens one at once.
import { lazy } from 'react';

const loadPersonDrawer = () => import('./person/PersonDrawer.tsx');
const loadAdminView = () => import('./list/AdminView.tsx');
const loadDepartmentsView = () => import('./departments/DepartmentsView.tsx');
const loadDepartmentDialog = () => import('./departments/DepartmentDialog.tsx');
const loadAddDrawer = () => import('./forms/AddPersonDrawer.tsx');
const loadEditDrawer = () => import('./forms/EditPersonDrawer.tsx');
const loadBulkDrawer = () => import('./bulk/BulkDrawer.tsx');
const loadOrgTreeView = () => import('./tree/OrgTreeView.tsx');

export const PersonDrawer = lazy(() => loadPersonDrawer().then((module) => ({ default: module.PersonDrawer })));
export const AdminView = lazy(() => loadAdminView().then((module) => ({ default: module.AdminView })));
export const DepartmentsView = lazy(() => loadDepartmentsView().then((module) => ({ default: module.DepartmentsView })));
export const DepartmentDialog = lazy(() => loadDepartmentDialog().then((module) => ({ default: module.DepartmentDialog })));
export const AddPersonDrawer = lazy(() => loadAddDrawer().then((module) => ({ default: module.AddPersonDrawer })));
export const EditPersonDrawer = lazy(() => loadEditDrawer().then((module) => ({ default: module.EditPersonDrawer })));
export const BulkDrawer = lazy(() => loadBulkDrawer().then((module) => ({ default: module.BulkDrawer })));
export const OrgTreeView = lazy(() => loadOrgTreeView().then((module) => ({ default: module.OrgTreeView })));

/** Fetches the details drawer's code. Safe to call twice: the module loader caches. */
export function preloadPerson(): Promise<unknown> {
  return loadPersonDrawer();
}

/** Fetches everything an admin's views and overlays are made of. Safe to call twice. */
export function preloadAdmin(): Promise<unknown> {
  return Promise.all([loadAdminView(), loadDepartmentsView(), loadDepartmentDialog(), loadAddDrawer(), loadEditDrawer(), loadBulkDrawer()]);
}
