// A tick on an item, as the three places that have one want it: the box changes at once and stands until the page has
// been read again, and a refusal puts it back with a message. Shared by the meeting's two cards and the list of action
// items across meetings.
import { useState } from 'react';
import { useToggleItem } from '../mutations.ts';

export interface TickItem {
  /** The item's state on screen: a tick in flight stands in for the server's. */
  readonly isDone: (itemId: string, done: boolean) => boolean;
  readonly tick: (target: { meetingId: string; itemId: string }, done: boolean) => void;
  /** The last refusal of a tick, or null. */
  readonly refusal: unknown;
  readonly clearRefusal: () => void;
}

/** `onStart` runs when a tick starts, for a card whose other writes share the message line. */
export function useTickItem(onStart?: () => void): TickItem {
  const toggle = useToggleItem();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  // the last refusal, held here: the mutation's own error is the latest call's, which a quick second tick would clear
  const [refusal, setRefusal] = useState<unknown>(null);
  return {
    isDone: (itemId, done) => ticks[itemId] ?? done,
    tick: ({ meetingId, itemId }, done) => {
      setTicks((current) => ({ ...current, [itemId]: done }));
      setRefusal(null);
      onStart?.();
      // `mutate`'s own callbacks fire for the latest call only, so a tick followed quickly by another would never clear
      void toggle
        .mutateAsync({ meetingId, itemId, done })
        .catch((error: unknown) => setRefusal(error))
        .finally(() => setTicks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== itemId))));
    },
    refusal,
    clearRefusal: () => setRefusal(null),
  };
}
