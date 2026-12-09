// @vitest-environment node
import type { WsOkrKeyResult } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { GOALS } from '../copy.ts';
import { confirmText, drawerTitle, submitLabels } from './mode.ts';

const KEY_RESULT = { id: 'kr-1', title: 'Invoices on the new service' } as WsOkrKeyResult;

describe('the goal drawer’s words', () => {
  it('is titled with the goal while viewing, falling back before it is known, and with the form’s own while in one', () => {
    expect(drawerTitle({ kind: 'view' }, 'Ship it')).toBe('Ship it');
    expect(drawerTitle({ kind: 'view' }, undefined)).toBe(GOALS.drawer.fallbackTitle);
    expect(drawerTitle({ kind: 'edit' }, 'Ship it')).toBe(GOALS.form.editTitle);
    expect(drawerTitle({ kind: 'kr', kr: null }, 'Ship it')).toBe(GOALS.kr.addTitle);
    expect(drawerTitle({ kind: 'kr', kr: KEY_RESULT }, 'Ship it')).toBe(GOALS.kr.editTitle);
    expect(drawerTitle({ kind: 'update', kr: KEY_RESULT }, 'Ship it')).toBe(GOALS.update.title);
    expect(drawerTitle({ kind: 'return' }, 'Ship it')).toBe(GOALS.approvals.returnTitle);
  });

  it('gives each form’s submit button its verb and its working word', () => {
    expect(submitLabels({ kind: 'edit' })).toEqual([GOALS.form.save, GOALS.form.saving]);
    expect(submitLabels({ kind: 'kr', kr: null })).toEqual([GOALS.kr.add, GOALS.kr.adding]);
    expect(submitLabels({ kind: 'kr', kr: KEY_RESULT })).toEqual([GOALS.kr.save, GOALS.kr.saving]);
    expect(submitLabels({ kind: 'update', kr: KEY_RESULT })).toEqual([GOALS.update.save, GOALS.update.saving]);
    expect(submitLabels({ kind: 'return' })).toEqual([GOALS.approvals.returnConfirm, GOALS.approvals.returning]);
  });

  it('names the goal in a confirmation, and the key result in a removal', () => {
    expect(confirmText('close', 'Ship it').title).toBe(GOALS.confirm.close.title('Ship it'));
    expect(confirmText('withdraw', 'Ship it').confirm).toBe(GOALS.confirm.withdraw.confirm);
    const removal = confirmText({ removeKr: KEY_RESULT }, 'Ship it');
    expect(removal.title).toBe(GOALS.confirm.removeKr.title(KEY_RESULT.title));
    expect(removal.keep).toBe(GOALS.confirm.removeKr.keep);
  });
});
