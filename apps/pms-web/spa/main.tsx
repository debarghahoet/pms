import './styles/index.css'; // first: the layer order comes before any component's CSS (11 §13.1)
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { createQueryClient } from './queryClient.ts';
import { AREAS, createAppRouter } from './router.tsx';
import { prefetchAreas } from './routing/prefetch.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

const queryClient = createQueryClient();
const router = createAppRouter({ queryClient });
// Tasks and Me are shown to everyone (09 §3.1). TODO(AG-10, WI-LL-21 step 2): the areas the session
// bootstrap lists for this person, since the browser never works out access itself (LL-28).
prefetchAreas(router, AREAS, ['tasks', 'me']);

createRoot(root).render(
  <StrictMode>
    <App router={router} queryClient={queryClient} />
  </StrictMode>,
);
