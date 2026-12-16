// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { heldButtonsOf } from './heldFooter.ts';

const ME = 'me';
const row = (more: Partial<Parameters<typeof heldButtonsOf>[0] & object> = {}) => ({ level: 'individual' as const, state: 'active' as const, approvalState: 'approved' as const, owner: { id: ME }, ...more });

describe('the buttons the goal drawer holds while the goal is read', () => {
  it('holds Return and Approve for someone else\'s goal that waits for this person\'s decision', () => {
    expect(heldButtonsOf(row({ owner: { id: 'x' }, state: 'draft', approvalState: 'submitted' }), ME, true)).toEqual(['return', 'approve']);
  });

  it('holds what an owner has by the goal\'s state: Edit, More and Submit for a draft; More alone while it waits, once closed', () => {
    expect(heldButtonsOf(row({ state: 'draft', approvalState: 'draft' }), ME, false)).toEqual(['more', 'edit', 'submit']);
    expect(heldButtonsOf(row({ state: 'draft', approvalState: 'returned' }), ME, false)).toEqual(['more', 'edit', 'submit']);
    expect(heldButtonsOf(row({ state: 'draft', approvalState: 'submitted' }), ME, false)).toEqual(['more']);
    expect(heldButtonsOf(row({ state: 'active' }), ME, false)).toEqual(['more', 'edit']);
    expect(heldButtonsOf(row({ state: 'closed' }), ME, false)).toEqual(['more']);
  });

  it('holds nothing it cannot be sure of: no row (an address opened without the lists), another level, someone else\'s goal outside the approvals, a self-decision, a cancelled goal', () => {
    expect(heldButtonsOf(undefined, ME, false)).toBeNull();
    expect(heldButtonsOf(row({ level: 'department' }), ME, false)).toBeNull();
    expect(heldButtonsOf(row({ owner: { id: 'x' } }), ME, false)).toBeNull();
    expect(heldButtonsOf(row({ state: 'draft', approvalState: 'submitted' }), ME, true)).toBeNull();
    expect(heldButtonsOf(row({ state: 'cancelled' }), ME, false)).toBeNull();
  });
});
