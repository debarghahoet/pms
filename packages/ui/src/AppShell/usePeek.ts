// The icon rail's hover and focus overlay: it opens PEEK_OPEN_DELAY after a mouse pointer comes onto the sidebar or
// keyboard focus lands in it, and closes PEEK_CLOSE_DELAY after both have gone. A touch screen has no hover, so it
// never opens this way (the pin button is its way in). Escape and following a link close it, and it stays closed until
// the pointer and focus have both left and come back. While a menu opened from the sidebar is up (the person menu, the
// Admin flyout: they are drawn outside the sidebar, so the pointer and focus are outside it), it stays as it is.
import { type FocusEvent, type KeyboardEvent, type PointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { PEEK_CLOSE_DELAY, PEEK_OPEN_DELAY } from './shell.ts';

export interface Peek {
  /** The overlay is open. */
  readonly open: boolean;
  /** Closes it now, and keeps it closed until the pointer and focus have left. */
  readonly dismiss: () => void;
  /** Spread on the sidebar's element. */
  readonly handlers: {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
    onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
    onFocus: (event: FocusEvent<HTMLElement>) => void;
    onBlur: (event: FocusEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
}

/** Whether a menu or popup that the sidebar opened is open now (a disclosure that says `aria-haspopup="false"` is not one). */
const holdsPopup = (root: HTMLElement | null): boolean => root?.querySelector('[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]') != null;

/** Keyboard focus, not a mouse click's: a press leaves focus in the sidebar, and that must not hold it open. */
function visibleFocus(target: EventTarget): boolean {
  try {
    return (target as Element).matches(':focus-visible');
  } catch {
    return true; // a browser that can't say: treat focus as the keyboard's
  }
}

/** Keyboard focus is in the sidebar now, as the document says: an element that was removed while it had focus sends no blur. */
function focusInside(root: HTMLElement | null): boolean {
  const active = document.activeElement;
  return root !== null && active !== null && active !== document.body && root.contains(active) && visibleFocus(active);
}

export function usePeek(enabled: boolean, root: RefObject<HTMLElement | null>): Peek {
  const [open, setOpen] = useState(false);
  const isOpen = useRef(false);
  const hover = useRef(false);
  const focus = useRef(false);
  const dismissed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const set = useCallback((value: boolean) => {
    isOpen.current = value;
    setOpen(value);
  }, []);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    focus.current = focus.current && focusInside(root.current);   // a link removed with focus (an Admin item closing) sends no blur
    if (!focus.current && !hover.current) dismissed.current = false;
    const want = !dismissed.current && (hover.current || focus.current);
    if (want === isOpen.current) return;
    timer.current = setTimeout(() => {
      if (holdsPopup(root.current)) {
        // a menu is up: look again once it has had its time
        if (!want) schedule();
        return;
      }
      set(want);
    }, want ? PEEK_OPEN_DELAY : PEEK_CLOSE_DELAY);
  }, [root, set]);

  const rest = useCallback(() => {
    if (!hover.current && !focus.current) dismissed.current = false;
    schedule();
  }, [schedule]);

  // pinned open, or no fixed sidebar: nothing hovers, and what was open closes
  useEffect(() => {
    if (enabled) return undefined;
    clearTimeout(timer.current);
    hover.current = false;
    focus.current = false;
    dismissed.current = false;
    set(false);
    return undefined;
  }, [enabled, set]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const dismiss = useCallback(() => {
    clearTimeout(timer.current);
    dismissed.current = true;
    set(false);
  }, [set]);

  return {
    open: enabled && open,
    dismiss,
    handlers: {
      onPointerEnter: (event) => {
        if (!enabled || event.pointerType === 'touch') return;
        hover.current = true;
        schedule();
      },
      onPointerLeave: (event) => {
        if (event.pointerType === 'touch') return;
        hover.current = false;
        rest();
      },
      onFocus: (event) => {
        if (!enabled || !visibleFocus(event.target)) return;
        focus.current = true;
        schedule();
      },
      onBlur: (event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        focus.current = false;
        rest();
      },
      onKeyDown: (event) => {
        if (event.key === 'Escape' && isOpen.current) dismiss();
      },
    },
  };
}
