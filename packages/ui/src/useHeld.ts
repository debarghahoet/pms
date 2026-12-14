import { useRef } from 'react';

/**
 * What an overlay shows, held while it leaves. A drawer or dialog whose page empties its content the moment it is told to close
 * (`id === undefined ? null : <Content/>`) would slide or fade away blank, so while `open` is false this gives back what it was
 * last given while open: the exit shows the panel as the person left it, and it is gone when the exit ends (ui-standards, Motion).
 * Open, it is the value as it is now.
 */
export function useHeld<T>(open: boolean, value: T): T {
  const held = useRef(value);
  if (open) held.current = value;
  return open ? value : held.current;
}
