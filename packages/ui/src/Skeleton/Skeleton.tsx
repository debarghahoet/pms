import { type CSSProperties, type ReactElement, type ReactNode, createContext, useContext, useEffect, useState } from 'react';
import styles from './Skeleton.module.css';

/** UX-29, 09 §3.7: nothing shows for the first 300 ms of a load. */
export const SKELETON_DELAY_MS = 300;
/** 11 §11.6 rule 4: a list's skeleton shows 5 rows and owns everything below it in its region. */
export const SKELETON_ROWS = 5;

/**
 * How long a loading region waits before it shows its bars. A page's skeleton is on the screen only because its page was already
 * waited for (the router's 300 ms, or the first paint of a visit, which is drawn at once), so its regions show with it: they sit in
 * `SkeletonNow` and wait for nothing.
 */
const SkeletonDelay = createContext<number>(SKELETON_DELAY_MS);

/** Every loading region inside shows its bars from its first frame. For a page's skeleton, which has been waited for already. */
export function SkeletonNow({ children }: { children?: ReactNode }): ReactElement {
  return <SkeletonDelay value={0}>{children}</SkeletonDelay>;
}

export interface SkeletonRegionProps {
  'aria-busy'?: true;
  'data-skeleton'?: 'pending' | 'shown';
  style?: CSSProperties;
}

// Inline, not in the CSS Module: a consumer that imports only the hook would otherwise lose the
// rule when the bundler drops the module's unused class map (seen in a Vite library build).
const PENDING: CSSProperties = { visibility: 'hidden' };

/**
 * CMP-27, as 11 §11.6 rule 1 has it: the skeleton is a component's own loading state, in its own
 * boxes, so this is the timing and the busy flag for that state. Spread the result on the region.
 * While `loading`, the region is `aria-busy` and keeps its box from the first render; it stays
 * invisible for 300 ms (`pending`, `visibility: hidden` inline), then shows its bars and real
 * labels (`shown`). Merge `style` if the region has its own.
 */
export function useSkeleton(loading: boolean): SkeletonRegionProps {
  const delay = useContext(SkeletonDelay);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!loading || delay === 0) return undefined;
    const timer = setTimeout(() => setWaited(true), delay);
    return () => {
      clearTimeout(timer);
      setWaited(false);
    };
  }, [loading, delay]);
  if (!loading) return {};
  return waited || delay === 0 ? { 'aria-busy': true, 'data-skeleton': 'shown' } : { 'aria-busy': true, 'data-skeleton': 'pending', style: PENDING };
}

export interface SkeletonBarProps {
  /** How much of the line the stand-in run covers; vary it so rows don't look identical. */
  width?: `${number}%`;
}

/**
 * A data text run while loading: one line high (`1lh`) at the surrounding text token, so the
 * loaded text lands in the same box (11 §11.6). Put it where the text will be.
 */
export function SkeletonBar({ width = '60%' }: SkeletonBarProps): ReactElement {
  return <span className={styles.bar} style={{ '--bar': width } as CSSProperties} data-component="skeleton-bar" aria-hidden="true" />;
}
