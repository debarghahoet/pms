// The way into staging's persona sign-in (08 §A4.1a, guard 5). Its code is one chunk, ./personas.tsx, imported only
// inside `import.meta.env.MODE === 'staging'`: Vite replaces the mode at build time, so production's build folds each
// branch to its `null` and has no chunk, no picker and no step-up form (test 4c, `npm run check:spa`).
import { lazyPage, type LazyPage } from '../../routing/lazyPage.ts';
import type { RouterContext } from '../../routing/shell.tsx';

let signIn: LazyPage | undefined;

/** Staging's SCR-01 actions: the provider's button, held until staging's OAuth client is set up, and the persona picker. */
export function stagingSignIn(): LazyPage | null {
  if (import.meta.env.MODE === 'staging') {
    signIn ??= lazyPage(() => import('./personas.tsx'), 'StagingSignIn');
    return signIn;
  }
  return null;
}

/**
 * A route loader's part: on staging, the chunk and the persona list (API-163), so the page's first paint has both and
 * nothing moves when the list arrives (LS-5). A failed list stays in its query, for the form to say.
 */
export async function prepareStaging(context: Pick<RouterContext, 'api' | 'queryClient'>): Promise<void> {
  if (import.meta.env.MODE === 'staging') {
    const personas = await import('./personas.tsx');
    await Promise.all([stagingSignIn()?.preload(), personas.preparePersonas(context)]);
  }
}
