// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { heldDetailsButtons } from './heldFooter.ts';

const ME = 'me';
const row = (more: { subject?: string; state?: 'active' | 'archived'; periodFrom?: string } = {}) => ({ subject: { id: more.subject ?? ME, displayName: 'x' }, state: more.state ?? ('active' as const), periodFrom: more.periodFrom ?? '2026-10-01' });

describe('the buttons the target drawer holds while the target is read', () => {
  it('holds Add entry alone for one\'s own target', () => {
    expect(heldDetailsButtons(row(), ME, false, '2026-12-10')).toEqual({ change: false, enter: true });
  });
  it('holds Archive, Edit and Add entry for someone else\'s (a manager\'s or an admin\'s), and for an admin\'s own', () => {
    expect(heldDetailsButtons(row({ subject: 'x' }), ME, false, '2026-12-10')).toEqual({ change: true, enter: true });
    expect(heldDetailsButtons(row(), ME, true, '2026-12-10')).toEqual({ change: true, enter: true });
  });
  it('holds no entry before the period begins, and nothing for an archived target', () => {
    expect(heldDetailsButtons(row({ periodFrom: '2027-01-01' }), ME, false, '2026-12-10')).toEqual({ change: false, enter: false });
    expect(heldDetailsButtons(row({ subject: 'x', state: 'archived' }), ME, false, '2026-12-10')).toEqual({ change: false, enter: false });
  });
  it('holds nothing without the target\'s row (an address opened without the list)', () => {
    expect(heldDetailsButtons(undefined, ME, false, '2026-12-10')).toBeNull();
  });
});
