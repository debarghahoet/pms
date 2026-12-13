import { useRef } from 'react';

export interface OverlayTarget<T> {
  /** The target while there is one, and the last one there was after it goes: what the overlay shows while it leaves. Undefined until the first opening. */
  readonly shown: T | undefined;
  /** Whether there is a target now: the overlay's `isOpen`. */
  readonly open: boolean;
  /** Changes at each opening, so a new opening starts clean (no note, no refusal left over from the last). */
  readonly key: number;
}

/**
 * For a dialog or drawer an area opens for one thing (a goal to return, a comment to delete): mount it once there has been a thing,
 * keep it mounted, and drive `isOpen` from `open`. Unmounting it the moment the thing goes would cut it: the kit's exit fade
 * (ui-standards, Motion) only runs on an overlay that is still there when it is told to close.
 *
 * `<X key={key} thing={shown} isOpen={open} />` inside `shown === undefined ? null : …`. Pass `true` for an overlay with no thing.
 */
export function useOverlayTarget<T>(target: T | null | undefined): OverlayTarget<T> {
  const last = useRef<T | undefined>(undefined);
  const opens = useRef(0);
  const was = useRef(false);
  const open = target !== null && target !== undefined;
  if (open && !was.current) opens.current += 1;
  was.current = open;
  if (open) last.current = target;
  return { shown: open ? target : last.current, open, key: opens.current };
}
