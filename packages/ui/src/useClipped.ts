import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Whether the words in `ref` do not fit their box (a fade at the edge is drawn only then: a name that fits is whole and is never faded).
 * Read again when the box is resized or `dependency` changes.
 */
export function useClipped(ref: RefObject<HTMLElement | null>, dependency: unknown): boolean {
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return undefined;
    const read = (): void => setClipped(node.scrollWidth > node.clientWidth + 1);
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, dependency]);
  return clipped;
}
