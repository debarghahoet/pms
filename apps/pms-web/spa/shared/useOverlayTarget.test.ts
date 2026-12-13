// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useOverlayTarget } from './useOverlayTarget.ts';

describe('useOverlayTarget', () => {
  it('holds the last thing while the overlay leaves, and starts each opening clean', () => {
    const { result, rerender } = renderHook(({ target }: { target: string | null }) => useOverlayTarget(target), { initialProps: { target: null as string | null } });
    expect(result.current).toEqual({ shown: undefined, open: false, key: 0 });
    rerender({ target: 'goal A' });
    expect(result.current).toEqual({ shown: 'goal A', open: true, key: 1 });
    rerender({ target: 'goal B' }); // another thing while open: the same opening
    expect(result.current).toEqual({ shown: 'goal B', open: true, key: 1 });
    rerender({ target: null });
    expect(result.current).toEqual({ shown: 'goal B', open: false, key: 1 }); // still there to fade out
    rerender({ target: 'goal B' });
    expect(result.current.key).toBe(2);
  });
});
