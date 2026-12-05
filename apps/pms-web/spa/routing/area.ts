import type { AnyRoute } from '@tanstack/react-router';

/**
 * One area of the app (08 §2.6, D80): its routes, whose pages share one lazy chunk, and a way to download that
 * chunk before it is needed (11 §11.4 rule 7). Declare an area with `satisfies Area`, so its routes keep their
 * paths' types, and add it to `AREAS` in spa/router.tsx.
 */
export interface Area {
  id: string;
  routes: readonly AnyRoute[];
  prefetch: () => Promise<void>;
}
