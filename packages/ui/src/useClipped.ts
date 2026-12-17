import { type RefObject, useLayoutEffect, useState } from 'react';

/**
 * Whether the words in `ref` do not fit their box (a fade at the edge is drawn only then: a name that fits is whole and is never faded).
 * `axis` is the way they run out: along a line (`x`, the default), or past the last line a box has room for (`y`).
 * Read again when the box is resized or `dependency` changes.
 */
export function useClipped(ref: RefObject<HTMLElement | null>, dependency: unknown, axis: 'x' | 'y' = 'x'): boolean {
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return undefined;
    const read = (): void => setClipped(axis === 'x' ? node.scrollWidth > node.clientWidth + 1 : node.scrollHeight > node.clientHeight + 1);
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, dependency, axis]);
  return clipped;
}
