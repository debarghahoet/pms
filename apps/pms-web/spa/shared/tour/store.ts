// How the rest of the app reaches the tours: `startTour()` for anything that can press a button, `useTour()` for a
// menu that lists them. Both go through one small store the mounted host publishes to, so this file imports nothing
// from the shell (which imports the host) or from the workspace's context. With no host mounted `startTour` does
// nothing: there is nobody signed in to show a tour to.
import { useSyncExternalStore } from 'react';
import { TOUR } from './copy.ts';
import type { TourId } from './tours.ts';

export interface TourChoice {
  readonly id: TourId;
  /** The menu entry's words. */
  readonly label: string;
}

export interface TourSnapshot {
  /** The tours this person may take now, in order. Empty while no host is mounted, or while it is suppressed. */
  readonly tours: readonly TourChoice[];
  /** The tour on screen. */
  readonly running: TourId | null;
}

const EMPTY: TourSnapshot = { tours: [], running: null };
let snapshot: TourSnapshot = EMPTY;
let starter: ((id: TourId) => void) | null = null;
const listeners = new Set<() => void>();

const same = (a: TourSnapshot, b: TourSnapshot): boolean =>
  a.running === b.running && a.tours.length === b.tours.length && a.tours.every((tour, i) => tour.id === b.tours[i]?.id);

/** The host's: publish what it offers, and how to start one. Call it again when either changes. */
export function publishTours(next: { readonly ids: readonly TourId[]; readonly running: TourId | null; readonly start: (id: TourId) => void }): void {
  // an admin's "Take the tour" is the combined one, so the employee tour, still there for them, has its own words
  const admin = next.ids.includes('admin');
  const incoming: TourSnapshot = { tours: next.ids.map((id) => ({ id, label: id === 'everyone' && admin ? TOUR.menu.everyoneForAdmin : TOUR.menu[id] })), running: next.running };
  starter = next.start;
  if (same(snapshot, incoming)) return;
  snapshot = incoming;
  for (const listener of [...listeners]) listener();
}

/** The host's, as it goes: nothing is offered and nothing starts. `start` names the host, so a newer one is not retracted. */
export function retractTours(start: (id: TourId) => void): void {
  if (starter !== start) return;
  starter = null;
  snapshot = EMPTY;
  for (const listener of [...listeners]) listener();
}

/** Starts a tour now (the first, for everyone, unless told which), at any time. A tour the person may not take, or no host: nothing. */
export function startTour(id: TourId = 'everyone'): void {
  if (starter === null || !snapshot.tours.some((tour) => tour.id === id)) return;
  starter(id);
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * For a menu: the tours the person may take, each with its entry's words, and `start`. `tours` is empty while
 * a tour cannot start (no host, or an admin viewing as someone), so render no entry then.
 */
export function useTour(): { readonly tours: readonly TourChoice[]; readonly running: TourId | null; readonly start: (id?: TourId) => void } {
  const now = useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
  return { tours: now.tours, running: now.running, start: startTour };
}
