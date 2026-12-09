// What the goal drawer is showing: the details, or one of its forms (it never opens a second overlay; only a confirmation
// may sit on top), and the words that go with each. Pure.
import type { WsOkrKeyResult } from '@pms/contracts/api';
import { GOALS } from '../copy.ts';

export type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'kr'; kr: WsOkrKeyResult | null } | { kind: 'update'; kr: WsOkrKeyResult } | { kind: 'return' };
export type Confirm = 'close' | 'cancel' | 'withdraw' | { removeKr: WsOkrKeyResult } | null;

/** The drawer's title: the goal's own while viewing, the form's while in one. `known` is the goal's title when it is known. */
export function drawerTitle(mode: Mode, known: string | undefined): string {
  switch (mode.kind) {
    case 'view':
      return known ?? GOALS.drawer.fallbackTitle;
    case 'edit':
      return GOALS.form.editTitle;
    case 'kr':
      return mode.kr === null ? GOALS.kr.addTitle : GOALS.kr.editTitle;
    case 'update':
      return GOALS.update.title;
    case 'return':
      return GOALS.approvals.returnTitle;
  }
}

/** The submit button's two labels in a form: the verb, and the word while it runs. */
export function submitLabels(mode: Mode): readonly [string, string] {
  switch (mode.kind) {
    case 'edit':
      return [GOALS.form.save, GOALS.form.saving];
    case 'kr':
      return mode.kr === null ? [GOALS.kr.add, GOALS.kr.adding] : [GOALS.kr.save, GOALS.kr.saving];
    case 'update':
      return [GOALS.update.save, GOALS.update.saving];
    default:
      return [GOALS.approvals.returnConfirm, GOALS.approvals.returning];
  }
}

export interface ConfirmText {
  title: string;
  body: string;
  keep: string;
  confirm: string;
}

/** The confirmation dialog's words for what is being confirmed, named after the goal (`goalTitle`). */
export function confirmText(confirm: NonNullable<Confirm>, goalTitle: string): ConfirmText {
  if (typeof confirm === 'object') {
    const text = GOALS.confirm.removeKr;
    return { title: text.title(confirm.removeKr.title), body: text.body, keep: text.keep, confirm: text.confirm };
  }
  const text = GOALS.confirm[confirm];
  return { title: text.title(goalTitle), body: text.body, keep: GOALS.confirm.keep, confirm: text.confirm };
}
