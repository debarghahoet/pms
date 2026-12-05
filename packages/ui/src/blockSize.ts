import { useLayoutEffect, useRef } from 'react';

/**
 * Writes an element's border-box block size to a custom property on the root element, and keeps it current with a
 * ResizeObserver (11 §11.7 rule 6). It is set through the CSSOM, which a CSP without 'unsafe-inline' allows.
 * `key` re-targets it; with no element the size is 0. One writer per property: NoticeBar writes `--dock-size`, the
 * sticky ActionBar `--dock-offset`, and AppShell's header `--header-size` (through its own copy of this hook).
 */
export function useBlockSizeProperty(property: string, target: () => Element | null | undefined, key: unknown): void {
  const shell = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const element = target();
    const root = (element ?? document.body).ownerDocument.documentElement;
    shell.current = root;
    const write = (): void => {
      root.style.setProperty(property, `${element ? element.getBoundingClientRect().height : 0}px`);
    };
    write();
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(write);
    observer.observe(element);
    return () => observer.disconnect();
  }, [key, property]); // `key` stands for the target, which is read from a ref
  // Once, on unmount: the next writer measures its own.
  useLayoutEffect(
    () => () => {
      shell.current?.style.removeProperty(property);
    },
    [property],
  );
}
