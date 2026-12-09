import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { documentTitle } from '../../../routing/titles.ts';

/**
 * Names an outcome shown in a route's place, after each route render too, as the maintenance page does
 * (../../../routing/outcomes.tsx): the route's own title would name the page it couldn't show.
 */
export function useOutcomeTitle(title: string): void {
  const router = useRouter();
  useEffect(() => {
    const name = () => {
      document.title = documentTitle(title);
    };
    name();
    return router.subscribe('onRendered', name);
  }, [router, title]);
}
