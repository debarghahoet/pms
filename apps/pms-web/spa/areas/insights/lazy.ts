// The parts of the page that load as chunks of their own, apart from the page's: the two drawers (rarely opened, and
// only from a link) and the People tab (a secondary tab). The drawers stay mounted, closed, so their code is fetched
// right behind the page without holding it up, and the first press on a figure opens one at once.
import { lazy } from 'react';

export const FigureDrawer = lazy(() => import('./drawers/FigureDrawer.tsx').then((module) => ({ default: module.FigureDrawer })));
export const PersonDrawer = lazy(() => import('./drawers/PersonDrawer.tsx').then((module) => ({ default: module.PersonDrawer })));
export const PeopleTab = lazy(() => import('./components/people/PeopleTab.tsx').then((module) => ({ default: module.PeopleTab })));
