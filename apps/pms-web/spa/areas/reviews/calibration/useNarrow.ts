import { useSyncExternalStore } from 'react';

const QUERY = '(width < 600px)';

const subscribe = (notify: () => void): (() => void) => {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
const read = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;

/** Whether the screen is a phone's width (the kit's sheet breakpoint): a chart whose labels cannot fit across a phone is drawn as bars there. */
export const useNarrow = (): boolean => useSyncExternalStore(subscribe, read, () => false);
