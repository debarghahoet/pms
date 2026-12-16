// @vitest-environment happy-dom
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawerFooter } from './DrawerFooter.tsx';
import { type HeldButton, heldButtonsOf, rowOf } from './heldFooter.ts';

// the footer asks whether an admin is viewing as someone (a write is then disabled, never hidden): not here
vi.mock('../../../shared/viewAs/index.ts', () => ({ useViewOnly: () => false, viewOnlyProps: () => ({}) }));

afterEach(cleanup);

const can = (more: Partial<Record<'edit' | 'submit' | 'decide' | 'changeState', boolean>> = {}) => ({ edit: false, submit: false, decide: false, changeState: false, ...more });

describe('the buttons the goal drawer holds while the goal is read', () => {
  it('holds what the row says the person may do, in the loaded footer\'s order', () => {
    expect(heldButtonsOf({ can: can({ changeState: true, edit: true }) })).toEqual(['more', 'edit']);
    expect(heldButtonsOf({ can: can({ decide: true }) })).toEqual(['return', 'approve']);
    expect(heldButtonsOf({ can: can({ changeState: true, edit: true, submit: true }) })).toEqual(['more', 'edit', 'submit']);
    expect(heldButtonsOf({ can: can({ changeState: true }) })).toEqual(['more']);
  });

  it('holds Close alone for a row that offers no action (a goal one may only read), which is known, and nothing for no row at all', () => {
    expect(heldButtonsOf({ can: can() })).toEqual([]);
    expect(heldButtonsOf(undefined)).toBeNull();
  });
});

describe('the row a held footer reads, for a goal opened from another goal', () => {
  const ref = (id: string, more: Partial<Record<'edit' | 'submit' | 'decide' | 'changeState', boolean>> = {}) => ({ id, title: `Goal ${id}`, level: 'department' as const, can: can(more) });
  const read = {
    children: [{ ...ref('child'), progress: 0 }],
    parent: ref('parent', { edit: true, changeState: true }),
    ancestors: [ref('top', { changeState: true }), ref('parent', { edit: true, changeState: true })],
  } as unknown as WsOkrObjectiveDetail;

  it('finds the parent and every goal above it in a goal already read, so the hop up holds its buttons', () => {
    expect(heldButtonsOf(rowOf('parent', [], [read]))).toEqual(['more', 'edit']);
    expect(heldButtonsOf(rowOf('top', [], [read]))).toEqual(['more']);
    expect(rowOf('child', [], [read])?.title).toBe('Goal child');
  });

  it('finds nothing for a goal no list or read names', () => {
    expect(rowOf('elsewhere', [], [read, undefined])).toBeUndefined();
    expect(rowOf(undefined, [], [read])).toBeUndefined();
  });
});

// The footer drawn while the goal is read must be the footer it ends with, for every combination of what a person may do with a goal.
const footerLabels = (props: { can: WsOkrObjectiveDetail['can'] | undefined; held: readonly HeldButton[] | null; state: 'draft' | 'active' }): string[] => {
  const none = () => undefined;
  const { container } = render(
    createElement(DrawerFooter, {
      mode: { kind: 'view' },
      can: props.can,
      state: props.state,
      held: props.held,
      formPending: false,
      submitPending: false,
      approvePending: false,
      onCancelForm: none,
      onEdit: none,
      onReturn: none,
      onApprove: none,
      onSubmit: none,
      onReopen: none,
      onConfirm: none,
    }),
  );
  const labels = [...container.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '');
  cleanup();
  return labels;
};

describe('a held goal footer and the loaded one', () => {
  const bools = [false, true];
  for (const edit of bools)
    for (const submit of bools)
      for (const decide of bools)
        for (const changeState of bools)
          it(`draw the same buttons for edit ${String(edit)}, submit ${String(submit)}, decide ${String(decide)}, change state ${String(changeState)}`, () => {
            const row = can({ edit, submit, decide, changeState });
            const loaded = footerLabels({ can: { ...row, addKeyResult: false, alignChild: false }, held: null, state: 'active' });
            const held = footerLabels({ can: undefined, held: heldButtonsOf({ can: row }), state: 'active' });
            expect(held).toEqual(loaded);
          });
});
