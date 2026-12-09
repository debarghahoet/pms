import { useRef } from 'react';

/**
 * `value` while there is one, and the last one there was after it goes: a drawer that closes keeps showing what it showed
 * while it slides away, so it does not empty first.
 */
export function useLastShown<T>(value: T | undefined): T | undefined {
  const last = useRef(value);
  if (value !== undefined) last.current = value;
  return value ?? last.current;
}
