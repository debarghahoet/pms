import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { FEEDBACK } from './copy.ts';

const FeedbackPage = lazyPage(() => import('./pages.tsx'), 'FeedbackPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const feedbackRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback',
  staticData: { title: FEEDBACK.title },
  component: FeedbackPage,
});

/** Feedback: 360 feedback requests and responses. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const feedbackArea = {
  id: 'feedback',
  routes: [feedbackRoute],
  prefetch: FeedbackPage.preload,
} as const satisfies Area;
