// @vitest-environment node
import type { WsOkrContext } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { GOALS } from '../copy.ts';
import { allowedLevels, canSend, createBody, createErrors, type CreateValues } from './createModel.ts';

const values = (more: Partial<CreateValues> = {}): CreateValues => ({ level: 'individual', title: 'Move billing', description: '', period: '2026-Q4', unitId: '', owner: { id: 'p1', displayName: 'Person A' }, parent: 'none', weight: 0, ...more });
const state = { tried: false, left: null, refused: [] as string[] };

describe('the new-goal form’s rules', () => {
  it('lets a person create only the levels the form context allows', () => {
    const can = (flags: Partial<WsOkrContext['can']>) => ({ can: { company: false, department: false, assign: false, ...flags } }) as WsOkrContext;
    expect(allowedLevels(null)).toEqual(['individual']);
    expect(allowedLevels(can({ department: true }))).toEqual(['individual', 'department']);
    expect(allowedLevels(can({ department: true, company: true }))).toEqual(['individual', 'department', 'company']);
  });

  it('asks for a title only once the person has tried to send, and always says when one is too long', () => {
    expect(createErrors(values({ title: ' ' }), state).title).toBeUndefined();
    expect(createErrors(values({ title: ' ' }), { ...state, tried: true }).title).toBe(GOALS.form.errors.title);
    expect(createErrors(values({ title: 'x'.repeat(500) }), state).title).toBeDefined();
  });

  it('refuses a weight above what is left, and names a field the server refused', () => {
    expect(createErrors(values({ weight: 60 }), { ...state, left: 50 }).weight).toBe(GOALS.form.errors.weight);
    expect(createErrors(values({ weight: 40 }), { ...state, left: 50 }).weight).toBeUndefined();
    expect(createErrors(values(), { ...state, refused: ['parentObjectiveId'] }).parent).toBe(GOALS.form.errors.parent);
  });

  it('may be sent once nothing the person can fix is wrong', () => {
    expect(canSend(values(), createErrors(values(), state))).toBe(true);
    expect(canSend(values({ title: '' }), createErrors(values({ title: '' }), state))).toBe(false);
    expect(canSend(values({ level: 'department' }), createErrors(values({ level: 'department' }), state))).toBe(false);
  });

  it('sends only what applies to the level: an owner for someone else, a parent when there is one, a weight above zero', () => {
    expect(createBody(values(), 'p1', false)).toEqual({ level: 'individual', periodKey: '2026-Q4', title: 'Move billing' });
    expect(createBody(values({ weight: 30, parent: 'g9' }), 'p2', true)).toEqual({ level: 'individual', periodKey: '2026-Q4', title: 'Move billing', ownerPersonId: 'p2', parentObjectiveId: 'g9', weight: 30 });
    expect(createBody(values({ level: 'company', parent: 'g9', weight: 30 }), 'p1', false)).toEqual({ level: 'company', periodKey: '2026-Q4', title: 'Move billing' });
    expect(createBody(values({ level: 'department', unitId: 'u1' }), 'p1', false)).toMatchObject({ orgUnitId: 'u1' });
  });
});
