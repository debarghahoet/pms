import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { SELF_FEEDBACK } from './copy.ts';
import { SelfFeedbackPending } from './skeleton.tsx';

const SelfFeedbackPage = lazyPage(() => import('./pages.tsx'), 'SelfFeedbackPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const selfFeedbackRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/self-feedback',
  staticData: { title: SELF_FEEDBACK.title },
  pendingComponent: SelfFeedbackPending,
  component: SelfFeedbackPage,
});

/** Self feedback: asked for by a manager, or given at any time. The id is the pilot navigation's (routing/nav.ts). */
export const selfFeedbackArea = {
  id: 'self_feedback',
  routes: [selfFeedbackRoute],
  prefetch: SelfFeedbackPage.preload,
} as const satisfies Area;
