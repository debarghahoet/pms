import './styles/index.css'; // first: the layer order comes before any component's CSS (11 §13.1)
import { navItemsFor } from '@pms/contracts/api';
import { fontsReady } from '@pms/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { api, system } from './apiClient.ts';
import { createQueryClient } from './queryClient.ts';
import { AREAS, LINKED_AREAS, PILOT_AREAS, createAppRouter } from './router.tsx';
import { pilotNavIds } from './routing/nav.ts';
import { prefetchAreas } from './routing/prefetch.ts';
import { PRODUCT } from './routing/product.ts';
import { cachedSession } from './routing/session.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

const queryClient = createQueryClient();
const router = createAppRouter({ queryClient, api, system });
// The areas in this person's navigation, from the session the first page bootstrapped: the browser never works
// out access itself (LL-28). The linked areas (check-ins) are anyone's. Before sign-in there is no session, so
// nothing is fetched.
if (PRODUCT === 'pilot') {
  // the pilot's areas in this person's navigation (routing/nav.ts, PILOT_NAV); it has no linked areas
  prefetchAreas(router, PILOT_AREAS, () => {
    const session = cachedSession(queryClient);
    return session ? pilotNavIds(session.capabilities) : [];
  });
} else {
  prefetchAreas(router, [...AREAS, ...LINKED_AREAS], () => {
    const session = cachedSession(queryClient);
    return session ? [...navItemsFor(session.capabilities), ...LINKED_AREAS.map((area) => area.id)] : [];
  });
}

// Render once Manrope is here (or after a bound), so a font that lands late cannot move text that is already laid out (LS-11).
await fontsReady();
createRoot(root).render(
  <StrictMode>
    <App router={router} queryClient={queryClient} />
  </StrictMode>,
);
