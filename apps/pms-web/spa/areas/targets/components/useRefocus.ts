import { type RefObject, useEffect, useRef } from 'react';

const FIRST_FIELD = 'input:not([type="hidden"]), textarea, [role="spinbutton"], button';

/**
 * Keeps a keyboard where it was when what it stood on is replaced: when `key` changes, focus goes to the first field inside
 * `scope`, or to the dialog around it when there is none (the details, after a form is left). Not on the first render, which
 * is the overlay's own focus. React Aria moves focus into an overlay when it opens, but not when the button that was pressed
 * inside it is swapped for another view.
 */
export function useRefocus(scope: RefObject<HTMLElement | null>, key: string | number): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const root = scope.current;
    if (root === null) return;
    (root.querySelector<HTMLElement>(FIRST_FIELD) ?? root.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]'))?.focus();
  }, [scope, key]);
}
