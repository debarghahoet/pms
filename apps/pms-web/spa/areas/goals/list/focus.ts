// Where focus goes when the control that had it leaves the page. A row that is approved or returned takes its buttons with
// it, and focus would drop to the top of the document; these put it on the next row, or on the empty state's heading when
// there is no row left. Used by the approvals list, whose Approve buttons carry `data-focus-row=<goal id>`.

/** The id of the row that takes the place of `id` when it leaves: the one after it, else the one before, else none. */
export function neighbourOf(ids: readonly string[], id: string): string | null {
  const at = ids.indexOf(id);
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

/** Focuses the row of `id` in `box`, or the first heading in it (the empty state's) when there is no such row. */
export function focusRow(box: HTMLElement | null, id: string | null): void {
  if (box === null) return;
  const row = id === null ? null : box.querySelector<HTMLElement>(`[data-focus-row="${CSS.escape(id)}"]`);
  const target = row ?? box.querySelector<HTMLElement>('h2, h3, h4');
  if (target === null) return;
  if (row === null) target.setAttribute('tabindex', '-1');
  target.focus();
}
