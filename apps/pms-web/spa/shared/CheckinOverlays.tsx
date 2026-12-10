// The check-in drawers' door for the pages that offer them (My tasks and Home's attention list open `?write=<record id>`; the record
// opens `?amend=<record id>`): the page keeps this one small piece, which holds the address's key, and the drawers' code (the
// check-ins area's chunk) loads the first time the address asks for one. The key's hook lives here, in the page, from its first paint,
// so closing a drawer the person opened goes Back to where they were, as the other overlays do (./overlay.ts).
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { useSearchOverlay } from './overlay.ts';

const loadWrite = () => import('../areas/checkins/drawer/WriteDrawer.tsx').then((module) => ({ default: module.WriteDrawer }));
const loadAmend = () => import('../areas/checkins/drawer/AmendDrawer.tsx').then((module) => ({ default: module.AmendDrawer }));
const WriteDrawer = lazy(loadWrite);
const AmendDrawer = lazy(loadAmend);

export interface CheckinOverlaysProps {
  /** Which drawer this page offers: writing a draft, or amending the shared record. */
  open: 'write' | 'amend';
  /** Fetches the drawer's code once the page is up, so the first press opens it at once (My tasks, whose rows open it). */
  preload?: boolean;
}

export function CheckinOverlays({ open, preload = false }: CheckinOverlaysProps): ReactNode {
  const overlay = useSearchOverlay(open);
  const [used, setUsed] = useState(overlay.value !== undefined);
  if (overlay.value !== undefined && !used) setUsed(true); // state adjusted while rendering, not in an effect
  useEffect(() => {
    // a failed fetch is retried by the press that needs the chunk, so it is not an error yet
    if (preload) void (open === 'write' ? loadWrite() : loadAmend()).catch(() => undefined);
  }, [open, preload]);
  if (!used) return null;
  return <Suspense fallback={null}>{open === 'write' ? <WriteDrawer overlay={overlay} /> : <AmendDrawer overlay={overlay} />}</Suspense>;
}
