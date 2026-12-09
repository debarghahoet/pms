// A record's overlay with an address (docs/dev/workspace-ui.md, "Overlays"; docs/design/dashboard-ux-analysis.md rule
// 18): a Drawer or Dialog that one query-string key opens. The URL opens it directly, Back closes it, and closing it
// by its own button, Escape or the scrim leaves no extra step in the history. Only the query string changes, so the
// page's loader does not run again and the list stays as it is under the overlay.
import { useLocation, useRouter } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';

export interface SearchOverlay {
  /** The key's value in the URL (the record's id), or undefined when the overlay is closed. */
  readonly value: string | undefined;
  /** Opens the overlay for `value`: a new history entry, so Back closes it. A link to `?key=value` does the same. */
  readonly open: (value: string) => void;
  /**
   * Closes it. Opened while the page was showing (by `open` or a link), that is Back, to the entry it was opened from.
   * When the page arrived with it open (a shared URL, a link from another page), it is the same entry without the key.
   */
  readonly close: () => void;
  /** For the overlay's `onOpenChange`: closes on false. */
  readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * `key` must be one the route's `validateSearch` returns, as an optional string (see the doc). Every other key in the
 * query string (a tab, a filter) is kept as it is.
 */
export function useSearchOverlay(key: string): SearchOverlay {
  const router = useRouter();
  const raw: unknown = useLocation({ select: (location) => (location.search as Record<string, unknown>)[key] });
  const value = typeof raw === 'string' && raw !== '' ? raw : undefined;
  // A change of query string alone keeps the page mounted, so this is true only for the entry the page arrived on.
  const arrivedOpen = useRef(value !== undefined);

  const open = useCallback(
    (next: string) => void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, [key]: next }) }),
    [router, key],
  );
  const close = useCallback(() => {
    if (!arrivedOpen.current) {
      router.history.back();
      return;
    }
    arrivedOpen.current = false;
    void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, [key]: undefined }), replace: true });
  }, [router, key]);
  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) close();
    },
    [close],
  );

  return { value, open, close, onOpenChange };
}
