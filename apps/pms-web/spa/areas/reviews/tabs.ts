// The tabs of the Reviews page that load on their own. Team, Cycles, Calibration and Grade scale are each a chunk, so My
// reviews, the first screen for everyone, does not carry the tables, drawers and forms of the others. The route's loader
// preloads the chunk of the tab it opens beside its data (`preloadTab`), so the page renders with its code present and no
// fallback ever stands in the page's place.
import { lazyPage, type LazyPage } from '../../routing/lazyPage.ts';
import type { ReviewsTab } from './model.ts';

export const TAB_PAGES: Readonly<Record<Exclude<ReviewsTab, 'mine'>, LazyPage>> = {
  team: lazyPage(() => import('./team/TeamTab.tsx'), 'TeamTab'),
  cycles: lazyPage(() => import('./cycles/CyclesTab.tsx'), 'CyclesTab'),
  calibration: lazyPage(() => import('./calibration/CalibrationTab.tsx'), 'CalibrationTab'),
  grades: lazyPage(() => import('./grades/GradesTab.tsx'), 'GradesTab'),
};

/** Fetches the code of a tab that has a chunk of its own; My reviews is in the page's. */
export const preloadTab = (tab: ReviewsTab): Promise<void> => (tab === 'mine' ? Promise.resolve() : TAB_PAGES[tab].preload());
