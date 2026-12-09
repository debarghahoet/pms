// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { focusRow, neighbourOf } from './focus.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the row that takes focus when one leaves', () => {
  it('is the one after, else the one before, else none', () => {
    expect(neighbourOf(['a', 'b', 'c'], 'b')).toBe('c');
    expect(neighbourOf(['a', 'b', 'c'], 'c')).toBe('b');
    expect(neighbourOf(['a'], 'a')).toBeNull();
  });

  it('is focused by its marker, or the empty state’s heading when no row is left', () => {
    document.body.innerHTML = '<div id="box"><h3>Nothing is waiting</h3><button data-focus-row="r1">Approve</button></div>';
    const box = document.getElementById('box');
    focusRow(box, 'r1');
    expect(document.activeElement?.textContent).toBe('Approve');
    focusRow(box, null);
    expect(document.activeElement?.tagName).toBe('H3');
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });
});
