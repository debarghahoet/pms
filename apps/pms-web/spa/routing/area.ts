import type { AnyRoute } from '@tanstack/react-router';

/**
 * One area of the app (08 §2.6, D80): its routes, whose pages share one lazy chunk, and a way to download that
 * chunk before it is needed (11 §11.4 rule 7). Create each route as its own `const`, then list them in the area's
 * object, declared with `satisfies Area`, and add the area to spa/router.tsx. A route created inside the object
 * takes `AnyRoute` as its contextual type, and TanStack Router infers its generics from that: the route, and with it
 * the whole tree, becomes `any`, so no path or search param is checked (router.test.ts guards this).
 */
export interface Area {
  id: string;
  routes: readonly AnyRoute[];
  prefetch: () => Promise<void>;
}
